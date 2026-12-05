package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"os"
	"strings"

	"zainsaham/internal/app"
	"zainsaham/internal/market"
	"zainsaham/internal/seed"
)

const usage = `Penggunaan: go run ./cmd/sync [-range rentang] [-only data] [kode...]
Di Docker:  zainsaham-sync [-range rentang] [-only data] [kode...]

Memperbarui harga, indikator teknikal, fundamental, dan berita semua emiten.
Bila kode emiten diberikan, hanya emiten itu yang diperbarui.

  -range   rentang harga: 5d, 1mo, 3mo, 6mo, 1y, 2y, 5y, 10y, atau max (bawaan 1mo)
  -only    data yang diperbarui, dipisah koma: prices, fundamentals, news,
           listings (bawaan prices,fundamentals,news). listings menambahkan
           emiten baru dari daftar emiten terbesar BEI sesuai LISTINGS_LIMIT.

Contoh:

  go run ./cmd/sync BBCA TLKM
  go run ./cmd/sync -only=news
  go run ./cmd/sync -only=listings
  go run ./cmd/sync -range=5y
`

var (
	rangeFlag = flag.String("range", "1mo", "")
	onlyFlag  = flag.String("only", "prices,fundamentals,news", "")
)

func main() {
	flag.Usage = func() { fmt.Fprint(flag.CommandLine.Output(), usage) }
	flag.Parse()

	app.Run(run)
}

func run(ctx context.Context, application *app.App) error {
	opts := market.SyncOptions{Range: *rangeFlag, Tickers: flag.Args()}
	listings := false

	for part := range strings.SplitSeq(*onlyFlag, ",") {
		switch strings.TrimSpace(part) {
		case "prices":
			opts.Prices = true
		case "fundamentals":
			opts.Fundamentals = true
		case "news":
			opts.News = true
		case "listings":
			listings = true
		default:
			return fmt.Errorf("data tidak dikenal: %s (pilih prices, fundamentals, news, atau listings)", part)
		}
	}

	if !market.ValidRange(opts.Range) {
		return fmt.Errorf("rentang tidak valid: %s (pilih %s)", opts.Range, strings.Join(market.Ranges, ", "))
	}

	if listings {
		if err := seed.IndexData(ctx, application.DB, application.Market, os.Stdout); err != nil {
			return err
		}
		added, failed, err := seed.RefreshListings(ctx, application.DB, application.Market, application.Listings,
			application.Listings.Limit(), application.Config.Yahoo.Delay, os.Stdout)
		if err != nil {
			return err
		}
		fmt.Printf("Daftar emiten: %d emiten baru ditambahkan, %d dilewati.\n", added, failed)
	}

	if !opts.Prices && !opts.Fundamentals && !opts.News {
		return nil
	}

	succeeded, failed, err := application.Market.SyncAll(ctx, opts, os.Stdout)
	if err != nil {
		return err
	}

	fmt.Printf("Selesai: %d berhasil, %d gagal.\n", succeeded, failed)

	if succeeded == 0 {
		return errors.New("semua saham gagal disinkronkan")
	}

	return nil
}
