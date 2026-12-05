package app

import (
	"context"
	"fmt"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"

	"gorm.io/gorm"
	"zainsaham/internal/analysis"
	"zainsaham/internal/config"
	"zainsaham/internal/database"
	"zainsaham/internal/gemini"
	"zainsaham/internal/httpapi"
	"zainsaham/internal/market"
)

type App struct {
	Config   config.Config
	DB       *gorm.DB
	Market   *market.Service
	Listings *market.ListingSource
	Analysis *analysis.Service
}

func New(cfg config.Config) (*App, error) {
	db, err := database.Open(cfg.Database)
	if err != nil {
		return nil, err
	}

	return &App{
		Config:   cfg,
		DB:       db,
		Market:   market.NewService(db, cfg.Yahoo, cfg.News),
		Listings: market.NewListingSource(cfg.Listings),
		Analysis: analysis.NewService(db, gemini.New(cfg.Gemini)),
	}, nil
}

func (a *App) Server() *httpapi.Server {
	return httpapi.NewServer(a.DB, a.Config.App, a.Market, a.Analysis)
}

func (a *App) Close() {
	if sqlDB, err := a.DB.DB(); err == nil {
		_ = sqlDB.Close()
	}
}

func Run(run func(ctx context.Context, application *App) error) {
	application, err := New(config.Load())
	if err == nil {
		ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
		err = run(ctx, application)
		stop()
		application.Close()
	}

	if err != nil {
		fmt.Fprintf(os.Stderr, "%s: %v\n", filepath.Base(os.Args[0]), err)
		os.Exit(1)
	}
}
