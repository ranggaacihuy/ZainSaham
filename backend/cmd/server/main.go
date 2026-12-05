package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"time"

	"github.com/gin-gonic/gin"
	"zainsaham/internal/app"
	"zainsaham/internal/database"
	"zainsaham/internal/scheduler"
	"zainsaham/internal/seed"
)

const usage = `Penggunaan: go run ./cmd/server
Di Docker:  zainsaham-server

Menjalankan REST API di APP_HOST:APP_PORT (bawaan 127.0.0.1:8000). Tabel
database diperbarui otomatis sebelum server berjalan.

Selama server berjalan, scheduler memperbarui harga setiap 15 menit pada jam
bursa dan pukul 17.00 WIB, berita setiap jam, serta fundamental dan daftar
emiten setiap Senin. Matikan scheduler dengan SCHEDULER_ENABLED=false.

Hentikan server dengan Ctrl+C.
`

func main() {
	flag.Usage = func() { fmt.Fprint(flag.CommandLine.Output(), usage) }
	flag.Parse()
	if flag.NArg() > 0 {
		flag.Usage()
		os.Exit(2)
	}

	app.Run(serve)
}

func serve(ctx context.Context, application *app.App) error {
	if err := database.Migrate(application.DB); err != nil {
		return err
	}

	if application.Config.App.Env == "production" {
		gin.SetMode(gin.ReleaseMode)
	}

	if application.Config.App.SchedulerEnabled {
		jobs, err := scheduler.Start(application.Market, func(ctx context.Context) (string, error) {
			if err := seed.IndexData(ctx, application.DB, application.Market, log.Writer()); err != nil {
				return "", err
			}
			added, failed, err := seed.RefreshListings(ctx, application.DB, application.Market, application.Listings,
				application.Listings.Limit(), application.Config.Yahoo.Delay, log.Writer())
			return fmt.Sprintf("%d emiten baru, %d gagal", added, failed), err
		})
		if err != nil {
			return err
		}
		defer jobs.Stop()
		log.Print("scheduler aktif: harga setiap 15 menit saat jam bursa dan 17.00 WIB, berita setiap jam, fundamental dan daftar emiten setiap Senin")
	}

	server := &http.Server{
		Addr:              application.Config.App.Address(),
		Handler:           application.Server().Router(),
		ReadHeaderTimeout: 10 * time.Second,
	}

	errs := make(chan error, 1)
	go func() {
		log.Printf("ZainSaham API berjalan di http://%s", server.Addr)
		errs <- server.ListenAndServe()
	}()

	select {
	case err := <-errs:
		if errors.Is(err, http.ErrServerClosed) {
			return nil
		}
		return err
	case <-ctx.Done():
		log.Print("menghentikan server…")
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		return server.Shutdown(shutdownCtx)
	}
}
