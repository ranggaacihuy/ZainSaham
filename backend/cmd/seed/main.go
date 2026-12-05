package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"os"

	"zainsaham/internal/app"
	"zainsaham/internal/database"
	"zainsaham/internal/seed"
)

const usage = `Penggunaan: go run ./cmd/seed
Di Docker:  zainsaham-seed

Menyiapkan database untuk pertama kali: membuat tabel, akun demo, data IHSG,
lalu emiten terbesar BEI beserta harga 5 tahun, fundamental, dan berita.
Butuh internet dan sekitar 5 menit.

Jumlah emiten diatur dengan LISTINGS_LIMIT (bawaan 100). Bila daftar emiten
tidak bisa diambil, seed memakai 21 emiten bawaan. Aman dijalankan ulang;
data yang sudah ada tidak dihapus.
`

func main() {
	flag.Usage = func() { fmt.Fprint(flag.CommandLine.Output(), usage) }
	flag.Parse()
	if flag.NArg() > 0 {
		flag.Usage()
		os.Exit(2)
	}

	app.Run(run)
}

func run(ctx context.Context, application *app.App) error {
	if err := database.Migrate(application.DB); err != nil {
		return err
	}

	if err := seed.DemoUser(application.DB, application.Config.App.BcryptCost); err != nil {
		return fmt.Errorf("gagal membuat akun demo: %w", err)
	}
	fmt.Printf("Akun demo siap: %s\n", seed.DemoEmail)

	fmt.Println("Mengambil data indeks…")
	if err := seed.IndexData(ctx, application.DB, application.Market, os.Stdout); err != nil {
		return fmt.Errorf("gagal menyiapkan indeks: %w", err)
	}

	listings := seed.ResolveListings(ctx, application.Listings, application.Listings.Limit(), os.Stdout)
	fmt.Printf("Mengambil %d emiten beserta harga 5 tahun, fundamental, dan berita…\n", len(listings))

	succeeded, failed := seed.Stocks(ctx, application.DB, application.Market, listings, application.Config.Yahoo.Delay, os.Stdout)
	fmt.Printf("Seed selesai: %d emiten berhasil, %d dilewati.\n", succeeded, failed)

	if succeeded == 0 {
		return errors.New("tidak ada emiten yang berhasil diambil, periksa koneksi internet")
	}

	return nil
}
