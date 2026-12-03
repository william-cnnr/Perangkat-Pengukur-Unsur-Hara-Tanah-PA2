
package main

import (
	"context"
	"log"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/joho/godotenv"
)

func main() {
	if err := godotenv.Load(); err != nil {
		log.Println("Peringatan: file .env tidak ditemukan; memakai environment sistem")
	}

	cfg, err := LoadConfig()
	if err != nil {
		log.Fatal("Konfigurasi gagal: ", err)
	}

	ctx := context.Background()

	db, err := pgxpool.New(ctx, cfg.DatabaseURL)
	if err != nil {
		log.Fatal("Gagal membuat koneksi database: ", err)
	}
	defer db.Close()

	if err := db.Ping(ctx); err != nil {
		log.Fatal("Gagal terhubung ke database: ", err)
	}

	_, err = db.Exec(ctx, `
		CREATE TABLE IF NOT EXISTS project_ai_analyses (
			id SERIAL PRIMARY KEY,
			username VARCHAR(255) NOT NULL,
			project_name VARCHAR(255) NOT NULL,
			analysis_text TEXT NOT NULL,
			data_signature VARCHAR(255) NOT NULL,
			created_at TIMESTAMPTZ DEFAULT NOW(),
			updated_at TIMESTAMPTZ DEFAULT NOW(),
			CONSTRAINT unique_user_project
				UNIQUE (username, project_name)
		)
	`)
	if err != nil {
		log.Fatal("Gagal memastikan tabel analisis AI tersedia: ", err)
	}

	api := &API{
		db:                 db,
		httpClient:         &http.Client{Timeout: 60 * time.Second},
		nominatimUserAgent: cfg.NominatimUserAgent,
	}

	r := chi.NewRouter()
	r.Use(middleware.RequestID)
	r.Use(middleware.RealIP)
	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)

	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   cfg.CORSOrigins,
		AllowedMethods:   []string{"GET", "POST", "OPTIONS"},
		AllowedHeaders:   []string{"Accept", "Authorization", "Content-Type", "X-Username"},
		AllowCredentials: false,
		MaxAge:           300,
	}))

	r.Get("/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		_, _ = w.Write([]byte("ok"))
	})

	// Endpoint publik
	r.Post("/api/register", api.HandleRegister)
	r.Post("/api/login", api.HandleLogin)
	r.Post("/api/data", api.HandleReceiveData)

	// Endpoint dengan autentikasi
	r.Group(func(r chi.Router) {
		r.Use(AuthMiddleware)

		r.Get("/api/dashboard", api.HandleDashboard)
		r.Get("/api/measurements", api.HandleMeasurementsList)
		r.Get("/api/measurements/{id}", api.HandleMeasurementDetail)
		r.Get("/api/project-ai-analysis", api.HandleGetProjectAIAnalysis)
		r.Post("/api/nutri-ai", api.HandleNutriAI)
	})

	log.Printf("API berjalan di %s", cfg.Addr())
	log.Fatal(http.ListenAndServe(cfg.Addr(), r))
}
