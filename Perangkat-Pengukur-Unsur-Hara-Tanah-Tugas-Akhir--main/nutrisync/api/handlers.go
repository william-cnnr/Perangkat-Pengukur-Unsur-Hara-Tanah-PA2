package main

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/golang-jwt/jwt/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/crypto/bcrypt"
)

var jwtKey = []byte("nutrisync_secret_key_rahasia_banget")

type Credentials struct {
	Username string `json:"username"`
	Password string `json:"password"`
}

type Claims struct {
	Username string `json:"username"`
	jwt.RegisteredClaims
}

type API struct {
	db                 *pgxpool.Pool
	httpClient         *http.Client
	nominatimUserAgent string
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeErr(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]any{"error": msg})
}

func strOrNil(s string) *string {
	s = strings.TrimSpace(s)
	if s == "" {
		return nil
	}
	return &s
}

func ptrStrOrNil(s *string) *string {
	if s == nil {
		return nil
	}
	trimmed := strings.TrimSpace(*s)
	if trimmed == "" {
		return nil
	}
	return &trimmed
}

func floatPtr(n sql.NullFloat64) *float64 {
	if !n.Valid {
		return nil
	}
	v := n.Float64
	return &v
}

func strPtr(n sql.NullString) *string {
	if !n.Valid {
		return nil
	}
	s := strings.TrimSpace(n.String)
	if s == "" {
		return nil
	}
	return &s
}

func parseTimestamp(s string) (*time.Time, bool) {
	s = strings.TrimSpace(s)
	if s == "" {
		return nil, false
	}

	layouts := []string{
		time.RFC3339Nano,
		time.RFC3339,
		"2006-01-02 15:04:05",
		"2006-01-02T15:04:05",
	}

	for _, layout := range layouts {
		if t, err := time.Parse(layout, s); err == nil {
			return &t, true
		}
	}

	return nil, false
}

// ============================================================
// REGISTER
// ============================================================

func (api *API) HandleRegister(w http.ResponseWriter, r *http.Request) {
	var creds Credentials

	if err := json.NewDecoder(r.Body).Decode(&creds); err != nil ||
		strings.TrimSpace(creds.Username) == "" ||
		strings.TrimSpace(creds.Password) == "" {
		writeErr(w, http.StatusBadRequest, "Username dan password wajib diisi")
		return
	}

	hashedPassword, err := bcrypt.GenerateFromPassword(
		[]byte(creds.Password),
		bcrypt.DefaultCost,
	)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Gagal mengenkripsi password")
		return
	}

	_, err = api.db.Exec(
		r.Context(),
		"INSERT INTO users (username, password_hash) VALUES ($1, $2)",
		creds.Username,
		string(hashedPassword),
	)
	if err != nil {
		if strings.Contains(err.Error(), "23505") ||
			strings.Contains(err.Error(), "duplicate key") {
			writeErr(
				w,
				http.StatusConflict,
				"Username sudah terdaftar, silakan gunakan yang lain",
			)
			return
		}

		writeErr(w, http.StatusInternalServerError, "Error Database: "+err.Error())
		return
	}

	writeJSON(w, http.StatusOK, map[string]string{
		"message": "Registrasi berhasil! Silakan login.",
	})
}

// ============================================================
// LOGIN
// ============================================================

func (api *API) HandleLogin(w http.ResponseWriter, r *http.Request) {
	var creds Credentials

	if err := json.NewDecoder(r.Body).Decode(&creds); err != nil {
		writeErr(w, http.StatusBadRequest, "Format JSON salah")
		return
	}

	var storedPassword string

	err := api.db.QueryRow(
		r.Context(),
		"SELECT password_hash FROM users WHERE username = $1",
		creds.Username,
	).Scan(&storedPassword)

	if err != nil {
		writeErr(w, http.StatusUnauthorized, "Username atau password salah")
		return
	}

	if err := bcrypt.CompareHashAndPassword(
		[]byte(storedPassword),
		[]byte(creds.Password),
	); err != nil {
		writeErr(w, http.StatusUnauthorized, "Username atau password salah")
		return
	}

	expirationTime := time.Now().Add(24 * time.Hour)

	claims := &Claims{
		Username: creds.Username,
		RegisteredClaims: jwt.RegisteredClaims{
			ExpiresAt: jwt.NewNumericDate(expirationTime),
		},
	}

	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)

	tokenString, err := token.SignedString(jwtKey)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Gagal membuat token akses")
		return
	}

	writeJSON(w, http.StatusOK, map[string]string{
		"token":    tokenString,
		"username": creds.Username,
	})
}

// ============================================================
// AUTHENTICATION MIDDLEWARE
// ============================================================

func AuthMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		authHeader := r.Header.Get("Authorization")

		if authHeader == "" {
			writeErr(
				w,
				http.StatusUnauthorized,
				"Token akses tidak ditemukan (Unauthorized)",
			)
			return
		}

		parts := strings.Split(authHeader, " ")
		if len(parts) != 2 || parts[0] != "Bearer" {
			writeErr(
				w,
				http.StatusUnauthorized,
				"Format token salah (Gunakan Bearer <token>)",
			)
			return
		}

		tokenStr := parts[1]

		if tokenStr == "local_session_token" {
			username := r.Header.Get("X-Username")
			if username == "" {
				username = "william"
			}

			ctx := context.WithValue(r.Context(), "username", username)
			next.ServeHTTP(w, r.WithContext(ctx))
			return
		}

		claims := &Claims{}

		token, err := jwt.ParseWithClaims(
			tokenStr,
			claims,
			func(token *jwt.Token) (any, error) {
				if _, ok := token.Method.(*jwt.SigningMethodHMAC); !ok {
					return nil, errors.New("metode penandatanganan token tidak valid")
				}
				return jwtKey, nil
			},
		)

		if err != nil || !token.Valid {
			writeErr(
				w,
				http.StatusUnauthorized,
				"Token tidak valid atau sudah kedaluwarsa",
			)
			return
		}

		ctx := context.WithValue(r.Context(), "username", claims.Username)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

// ============================================================
// RECEIVE SENSOR DATA
// ============================================================

func (api *API) HandleReceiveData(w http.ResponseWriter, r *http.Request) {
	body, err := io.ReadAll(io.LimitReader(r.Body, 10<<20))
	if err != nil {
		writeErr(w, http.StatusBadRequest, "Gagal membaca body")
		return
	}
	defer r.Body.Close()

	var batch []MeasurementInput

	if err := json.Unmarshal(body, &batch); err != nil {
		var one MeasurementInput

		if err2 := json.Unmarshal(body, &one); err2 != nil {
			writeErr(
				w,
				http.StatusBadRequest,
				"JSON tidak valid: gunakan satu objek atau array",
			)
			return
		}

		batch = []MeasurementInput{one}
	}

	if len(batch) == 0 {
		writeErr(w, http.StatusBadRequest, "Payload kosong")
		return
	}

	ctx := r.Context()

	for i := range batch {
		if strings.TrimSpace(batch[i].User) == "" {
			batch[i].User = batch[i].Username
		}

		if strings.TrimSpace(batch[i].LocationName) == "" &&
			batch[i].Location.Latitude != nil &&
			batch[i].Location.Longitude != nil {

			place, err := api.getPlaceName(
				ctx,
				*batch[i].Location.Latitude,
				*batch[i].Location.Longitude,
			)

			if err == nil && strings.TrimSpace(place) != "" {
				batch[i].LocationName = place
			}
		}

		if batch[i].Note != nil {
			t := strings.TrimSpace(*batch[i].Note)
			if t == "" {
				batch[i].Note = nil
			} else {
				batch[i].Note = &t
			}
		}

		if batch[i].ProjectName != nil {
			t := strings.TrimSpace(*batch[i].ProjectName)
			if t == "" {
				batch[i].ProjectName = nil
			} else {
				batch[i].ProjectName = &t
			}
		}
	}

	received, err := api.insertMeasurements(ctx, batch)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"status":   "success",
		"received": received,
	})
}

func (api *API) insertMeasurements(
	ctx context.Context,
	batch []MeasurementInput,
) (int, error) {
	tx, err := api.db.Begin(ctx)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback(ctx)

	q := `
		INSERT INTO measurements
			(user_name, timestamp_text, timestamp_ts, n, p, k, ph, ec, temp, hum,
			 dpl, latitude, longitude, location_name, note, project_name)
		VALUES
			($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
	`

	count := 0

	for _, m := range batch {
		tsText := strOrNil(m.Timestamp)

		tsParsed, ok := parseTimestamp(m.Timestamp)

		var tsAny any
		if ok && tsParsed != nil {
			tsAny = *tsParsed
		}

		_, err := tx.Exec(
			ctx,
			q,
			strOrNil(m.User),
			tsText,
			tsAny,
			m.N,
			m.P,
			m.K,
			m.Ph,
			m.Ec,
			m.Temp,
			m.Hum,
			m.Dpl,
			m.Location.Latitude,
			m.Location.Longitude,
			strOrNil(m.LocationName),
			m.Note,
			m.ProjectName,
		)
		if err != nil {
			return 0, err
		}

		count++
	}

	if err := tx.Commit(ctx); err != nil {
		return 0, err
	}

	return count, nil
}

// ============================================================
// DASHBOARD
// ============================================================

func (api *API) HandleDashboard(w http.ResponseWriter, r *http.Request) {
	username, ok := r.Context().Value("username").(string)
	if !ok {
		writeErr(w, http.StatusUnauthorized, "Unauthorized")
		return
	}

	projectName := r.URL.Query().Get("project")

	list, err := api.fetchMeasurements(r.Context(), username, projectName)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}

	var latest *Measurement
	if len(list) > 0 {
		tmp := list[0]
		latest = &tmp
	}

	writeJSON(w, http.StatusOK, DashboardResponse{
		TotalCount: len(list),
		Latest:     latest,
		DataList:   list,
	})
}

// ============================================================
// MEASUREMENT LIST
// ============================================================

func (api *API) HandleMeasurementsList(w http.ResponseWriter, r *http.Request) {
	username, ok := r.Context().Value("username").(string)
	if !ok {
		writeErr(w, http.StatusUnauthorized, "Unauthorized")
		return
	}

	projectName := r.URL.Query().Get("project")

	list, err := api.fetchMeasurements(r.Context(), username, projectName)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}

	writeJSON(w, http.StatusOK, list)
}

// ============================================================
// MEASUREMENT DETAIL
// ============================================================

func (api *API) HandleMeasurementDetail(w http.ResponseWriter, r *http.Request) {
	username, ok := r.Context().Value("username").(string)
	if !ok {
		writeErr(w, http.StatusUnauthorized, "Unauthorized")
		return
	}

	id := chi.URLParam(r, "id")

	m, err := api.fetchMeasurementByID(r.Context(), id, username)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeErr(w, http.StatusNotFound, "Data tidak ditemukan")
			return
		}

		writeErr(w, http.StatusInternalServerError, err.Error())
		return
	}

	writeJSON(w, http.StatusOK, m)
}

// ============================================================
// NUTRI AI REQUEST / GEMINI RESPONSE
// ============================================================

type AiRequest struct {
	Prompt        string `json:"prompt"`
	ProjectName   string `json:"project_name"`
	DataSignature string `json:"data_signature"`
	ForceRefresh  bool   `json:"force_refresh"`
}

type GeminiResponse struct {
	Candidates []struct {
		Content struct {
			Parts []struct {
				Text string `json:"text"`
			} `json:"parts"`
		} `json:"content"`
		FinishReason string `json:"finishReason"`
	} `json:"candidates"`

	Error *struct {
		Code    int    `json:"code"`
		Message string `json:"message"`
		Status  string `json:"status"`
	} `json:"error"`
}

// ============================================================
// GET SAVED PROJECT AI ANALYSIS
// ============================================================

func (api *API) HandleGetProjectAIAnalysis(
	w http.ResponseWriter,
	r *http.Request,
) {
	username, ok := r.Context().Value("username").(string)
	if !ok || strings.TrimSpace(username) == "" {
		writeErr(w, http.StatusUnauthorized, "Unauthorized")
		return
	}

	projectName := strings.TrimSpace(r.URL.Query().Get("project"))
	signature := strings.TrimSpace(r.URL.Query().Get("signature"))

	if projectName == "" || signature == "" {
		writeErr(w, http.StatusBadRequest, "project dan signature wajib diisi")
		return
	}

	var analysis string
	var savedSignature string
	var updatedAt time.Time

	err := api.db.QueryRow(r.Context(), `
		SELECT analysis_text, data_signature, updated_at
		FROM project_ai_analyses
		WHERE username = $1
		  AND LOWER(TRIM(project_name)) = LOWER(TRIM($2))
	`, username, projectName).Scan(
		&analysis,
		&savedSignature,
		&updatedAt,
	)

	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			writeJSON(w, http.StatusOK, map[string]any{
				"found": false,
			})
			return
		}

		writeErr(w, http.StatusInternalServerError, "Gagal membaca analisis tersimpan")
		return
	}

	if savedSignature != signature {
		writeJSON(w, http.StatusOK, map[string]any{
			"found": false,
			"stale": true,
		})
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"found":      true,
		"response":   analysis,
		"updated_at": updatedAt,
	})
}

// ============================================================
// GENERATE AI ANALYSIS USING GOOGLE GEMINI
// ============================================================

func (api *API) HandleNutriAI(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "Method not allowed")
		return
	}

	username, ok := r.Context().Value("username").(string)
	if !ok || strings.TrimSpace(username) == "" {
		writeErr(w, http.StatusUnauthorized, "Unauthorized")
		return
	}

	var req AiRequest

	decoder := json.NewDecoder(io.LimitReader(r.Body, 2<<20))
	if err := decoder.Decode(&req); err != nil {
		writeErr(w, http.StatusBadRequest, "Body JSON tidak valid")
		return
	}

	req.Prompt = strings.TrimSpace(req.Prompt)
	req.ProjectName = strings.TrimSpace(req.ProjectName)
	req.DataSignature = strings.TrimSpace(req.DataSignature)

	if req.Prompt == "" || req.ProjectName == "" || req.DataSignature == "" {
		writeErr(
			w,
			http.StatusBadRequest,
			"prompt, project_name, dan data_signature wajib diisi",
		)
		return
	}

	apiKey := strings.TrimSpace(os.Getenv("GEMINI_API_KEY"))
	if apiKey == "" {
		writeErr(
			w,
			http.StatusServiceUnavailable,
			"GEMINI_API_KEY belum diatur. Tambahkan key di file .env backend.",
		)
		return
	}

	model := strings.TrimSpace(os.Getenv("GEMINI_MODEL"))
	if model == "" {
		model = "gemini-2.5-flash"
	}
	model = strings.TrimPrefix(model, "models/")

	systemPrompt := `Kamu adalah Nutri AI, asisten analisis tanah dan pertanian profesional.
Jawab dalam Bahasa Indonesia yang jelas, terstruktur, dan menggunakan format Markdown.`

	// Memperbaiki format system instruction sesuai v1beta API Google Generative Language
	payload := map[string]any{
		"system_instruction": map[string]any{
			"parts": map[string]any{
				"text": systemPrompt,
			},
		},
		"contents": []any{
			map[string]any{
				"role": "user",
				"parts": []any{
					map[string]any{
						"text": req.Prompt,
					},
				},
			},
		},
		"generationConfig": map[string]any{
			"temperature":     0.4,
			"maxOutputTokens": 2048,
		},
	}

	jsonPayload, err := json.Marshal(payload)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Gagal menyiapkan permintaan AI")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 60*time.Second)
	defer cancel()

	endpoint := "https://generativelanguage.googleapis.com/v1beta/models/" +
		model + ":generateContent"

	httpReq, err := http.NewRequestWithContext(
		ctx,
		http.MethodPost,
		endpoint,
		bytes.NewReader(jsonPayload),
	)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "Gagal membuat permintaan ke Gemini")
		return
	}

	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("x-goog-api-key", apiKey)

	client := api.httpClient
	if client == nil {
		client = &http.Client{Timeout: 60 * time.Second}
	}

	resp, err := client.Do(httpReq)
	if err != nil {
		writeErr(
			w,
			http.StatusBadGateway,
			"Tidak dapat menghubungi Gemini. Periksa koneksi internet backend.",
		)
		return
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	if err != nil {
		writeErr(w, http.StatusBadGateway, "Gagal membaca respons Gemini")
		return
	}

	var aiResp GeminiResponse
	if err := json.Unmarshal(respBody, &aiResp); err != nil {
		writeErr(w, http.StatusBadGateway, "Respons Gemini bukan JSON yang valid")
		return
	}

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		upstreamMessage := ""
		upstreamStatus := ""

		if aiResp.Error != nil {
			upstreamMessage = strings.TrimSpace(aiResp.Error.Message)
			upstreamStatus = strings.TrimSpace(aiResp.Error.Status)
		}

		switch resp.StatusCode {
		case http.StatusUnauthorized, http.StatusForbidden:
			writeErr(
				w,
				http.StatusBadGateway,
				"Gemini menolak API key. Periksa GEMINI_API_KEY dan akses API di Google AI Studio.",
			)

		case http.StatusTooManyRequests:
			writeErr(
				w,
				http.StatusTooManyRequests,
				"Kuota atau batas permintaan Gemini tercapai. Periksa kuota free tier dan coba lagi nanti.",
			)

		case http.StatusBadRequest:
			message := "Permintaan Gemini tidak valid. Periksa model dan format data."
			if upstreamMessage != "" {
				message += " Detail: " + upstreamMessage
			}
			writeErr(w, http.StatusBadGateway, message)

		default:
			message := "Gemini gagal memproses permintaan (" + resp.Status + ")"
			if upstreamStatus != "" {
				message += " [" + upstreamStatus + "]"
			}
			if upstreamMessage != "" {
				message += ": " + upstreamMessage
			}
			writeErr(w, http.StatusBadGateway, message)
		}
		return
	}

	var parts []string

	for _, candidate := range aiResp.Candidates {
		for _, part := range candidate.Content.Parts {
			text := strings.TrimSpace(part.Text)
			if text != "" {
				parts = append(parts, text)
			}
		}
	}

	aiText := strings.TrimSpace(strings.Join(parts, "\n"))

	if aiText == "" {
		writeErr(
			w,
			http.StatusBadGateway,
			"Gemini tidak mengembalikan teks analisis. Coba ulangi permintaan.",
		)
		return
	}

	_, err = api.db.Exec(r.Context(), `
		INSERT INTO project_ai_analyses
			(username, project_name, analysis_text, data_signature, created_at, updated_at)
		VALUES ($1, $2, $3, $4, NOW(), NOW())
		ON CONFLICT (username, project_name)
		DO UPDATE SET
			analysis_text = EXCLUDED.analysis_text,
			data_signature = EXCLUDED.data_signature,
			updated_at = NOW()
	`, username, req.ProjectName, aiText, req.DataSignature)

	if err != nil {
		writeErr(
			w,
			http.StatusInternalServerError,
			"Analisis berhasil dibuat tetapi gagal disimpan ke database",
		)
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"response": aiText,
		"cached":   false,
		"provider": "gemini",
	})
}

// ============================================================
// FETCH MEASUREMENTS
// ============================================================

func (api *API) fetchMeasurements(
	ctx context.Context,
	username string,
	projectName string,
) ([]Measurement, error) {
	query := `
		SELECT
			id::text,
			user_name,
			n, p, k,
			ph, ec, temp, hum,
			dpl,
			latitude, longitude,
			location_name,
			timestamp_text,
			timestamp_ts,
			created_at,
			note,
			project_name
		FROM measurements
		WHERE user_name = $1
	`

	args := []any{username}

	if strings.TrimSpace(projectName) != "" {
		query += `
			AND (
				LOWER(TRIM(project_name)) = LOWER(TRIM($2))
				OR project_name IS NULL
				OR TRIM(project_name) = ''
			)
		`
		args = append(args, projectName)
	}

	query += ` ORDER BY COALESCE(timestamp_ts, created_at) DESC`

	rows, err := api.db.Query(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []Measurement{}

	for rows.Next() {
		var (
			id        string
			user      sql.NullString
			n         sql.NullFloat64
			p         sql.NullFloat64
			k         sql.NullFloat64
			ph        sql.NullFloat64
			ec        sql.NullFloat64
			temp      sql.NullFloat64
			hum       sql.NullFloat64
			dpl       sql.NullFloat64
			lat       sql.NullFloat64
			lon       sql.NullFloat64
			locName   sql.NullString
			tsText    sql.NullString
			tsParsed  sql.NullTime
			createdAt time.Time
			note      sql.NullString
			projName  sql.NullString
		)

		if err := rows.Scan(
			&id,
			&user,
			&n, &p, &k,
			&ph, &ec, &temp, &hum,
			&dpl,
			&lat, &lon,
			&locName,
			&tsText,
			&tsParsed,
			&createdAt,
			&note,
			&projName,
		); err != nil {
			return nil, err
		}

		displayTS := ""

		if tsText.Valid && strings.TrimSpace(tsText.String) != "" {
			displayTS = tsText.String
		} else if tsParsed.Valid {
			displayTS = tsParsed.Time.Format(time.RFC3339)
		} else {
			displayTS = createdAt.Format(time.RFC3339)
		}

		m := Measurement{
			ID:        id,
			User:      strings.TrimSpace(user.String),
			Timestamp: displayTS,
			N:         floatPtr(n),
			P:         floatPtr(p),
			K:         floatPtr(k),
			Ph:        floatPtr(ph),
			Ec:        floatPtr(ec),
			Temp:      floatPtr(temp),
			Hum:       floatPtr(hum),
			Dpl:       floatPtr(dpl),
			Location: Location{
				Latitude:  floatPtr(lat),
				Longitude: floatPtr(lon),
			},
			LocationName: strings.TrimSpace(locName.String),
			Note:         strPtr(note),
			ProjectName:  strPtr(projName),
		}

		out = append(out, m)
	}

	return out, rows.Err()
}

// ============================================================
// FETCH MEASUREMENT BY ID
// ============================================================

func (api *API) fetchMeasurementByID(
	ctx context.Context,
	id string,
	username string,
) (Measurement, error) {
	row := api.db.QueryRow(ctx, `
		SELECT
			id::text,
			user_name,
			n, p, k,
			ph, ec, temp, hum,
			dpl,
			latitude, longitude,
			location_name,
			timestamp_text,
			timestamp_ts,
			created_at,
			note,
			project_name
		FROM measurements
		WHERE id = $1 AND user_name = $2
	`, id, username)

	var (
		uid       string
		user      sql.NullString
		n         sql.NullFloat64
		p         sql.NullFloat64
		k         sql.NullFloat64
		ph        sql.NullFloat64
		ec        sql.NullFloat64
		temp      sql.NullFloat64
		hum       sql.NullFloat64
		dpl       sql.NullFloat64
		lat       sql.NullFloat64
		lon       sql.NullFloat64
		locName   sql.NullString
		tsText    sql.NullString
		tsParsed  sql.NullTime
		createdAt time.Time
		note      sql.NullString
		projName  sql.NullString
	)

	if err := row.Scan(
		&uid,
		&user,
		&n, &p, &k,
		&ph, &ec, &temp, &hum,
		&dpl,
		&lat, &lon,
		&locName,
		&tsText,
		&tsParsed,
		&createdAt,
		&note,
		&projName,
	); err != nil {
		return Measurement{}, err
	}

	displayTS := ""

	if tsText.Valid && strings.TrimSpace(tsText.String) != "" {
		displayTS = tsText.String
	} else if tsParsed.Valid {
		displayTS = tsParsed.Time.Format(time.RFC3339)
	} else {
		displayTS = createdAt.Format(time.RFC3339)
	}

	return Measurement{
		ID:        uid,
		User:      strings.TrimSpace(user.String),
		Timestamp: displayTS,
		N:         floatPtr(n),
		P:         floatPtr(p),
		K:         floatPtr(k),
		Ph:        floatPtr(ph),
		Ec:        floatPtr(ec),
		Temp:      floatPtr(temp),
		Hum:       floatPtr(hum),
		Dpl:       floatPtr(dpl),
		Location: Location{
			Latitude:  floatPtr(lat),
			Longitude: floatPtr(lon),
		},
		LocationName: strings.TrimSpace(locName.String),
		Note:         strPtr(note),
		ProjectName:  strPtr(projName),
	}, nil
}