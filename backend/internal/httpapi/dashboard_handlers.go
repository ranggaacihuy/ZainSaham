package httpapi

import (
	"errors"
	"math"
	"sort"

	"github.com/gin-gonic/gin"
	"github.com/ranggaacihuy/zainsaham/backend/internal/market"
	"github.com/ranggaacihuy/zainsaham/backend/internal/models"
	"gorm.io/gorm"
)

const (
	dashboardNews     = 5
	dashboardAnalyses = 3
	dashboardMovers   = 10
)

type mover struct {
	Stock   models.Stock    `json:"stock"`
	Summary *market.Summary `json:"summary"`
}

type analysisItem struct {
	models.AiAnalysis
	Stock *models.Stock `json:"stock"`
}

func (s *Server) dashboard(c *gin.Context) {
	user := currentUser(c)

	watchlist, err := s.watchlistItems(user.UserID)
	if err != nil {
		serverError(c, err)
		return
	}

	stockIDs := make([]uint, len(watchlist))
	for i, item := range watchlist {
		stockIDs[i] = item.StockID
	}

	news := []models.News{}
	analyses := []analysisItem{}

	if len(stockIDs) > 0 {
		var rows []models.News
		if err := s.db.Preload("Stock").
			Where("stock_id IN ? AND image_url IS NOT NULL", stockIDs).
			Order("published_at desc").
			Limit(dashboardNews * len(stockIDs)).
			Find(&rows).Error; err != nil {
			serverError(c, err)
			return
		}

		seen := map[string]bool{}
		for _, row := range rows {
			if !seen[row.SourceURL] && len(news) < dashboardNews {
				seen[row.SourceURL] = true
				news = append(news, row)
			}
		}

		if analyses, err = s.latestAnalyses(user.UserID, stockIDs); err != nil {
			serverError(c, err)
			return
		}
	}

	gainers, losers, lastDate, date, err := s.movers()
	if err != nil {
		serverError(c, err)
		return
	}

	stats, err := s.watchlistStats(stockIDs, date)
	if err != nil {
		serverError(c, err)
		return
	}

	index, err := s.marketIndex()
	if err != nil {
		serverError(c, err)
		return
	}

	ok(c, gin.H{
		"last_price_date": lastDate,
		"index":           index,
		"stats":           stats,
		"watchlist":       watchlist,
		"news":            news,
		"analyses":        analyses,
		"movers":          gin.H{"gainers": gainers, "losers": losers},
	})
}

func (s *Server) watchlistStats(ids []uint, date *models.Date) (gin.H, error) {
	var changes []float64
	if date != nil {
		summaries, err := s.market.Summaries(ids, market.SummaryOptions{AsOf: date})
		if err != nil {
			return nil, err
		}
		for _, summary := range summaries {
			if onDate(summary, date) {
				changes = append(changes, *summary.ChangePct)
			}
		}
	}

	up, down, sum := 0, 0, 0.0
	for _, change := range changes {
		sum += change
		if change > 0 {
			up++
		} else if change < 0 {
			down++
		}
	}

	var average *float64
	if len(changes) > 0 {
		average = new(math.Round(sum/float64(len(changes))*100) / 100)
	}

	return gin.H{"count": len(ids), "avg_change_pct": average, "up": up, "down": down}, nil
}

func onDate(summary *market.Summary, date *models.Date) bool {
	return summary != nil && summary.PriceDate != nil && summary.PriceDate.Equal(date.Time) && summary.ChangePct != nil
}

func (s *Server) latestAnalyses(userID uint, stockIDs []uint) ([]analysisItem, error) {
	sessions := s.db.Model(&models.AnalysisSession{}).
		Select("session_id").
		Where("user_id = ? AND stock_id IN ?", userID, stockIDs)

	var rows []models.AiAnalysis
	if err := s.db.Select("ai_analysis_id", "session_id", "model_name", "result", "created_at").
		Where("session_id IN (?)", sessions).
		Preload("Session.Stock").
		Order("created_at desc").
		Order("ai_analysis_id desc").
		Limit(dashboardAnalyses).
		Find(&rows).Error; err != nil {
		return nil, err
	}

	items := make([]analysisItem, len(rows))
	for i, row := range rows {
		items[i] = analysisItem{AiAnalysis: row}
		if row.Session != nil {
			items[i].Stock = row.Session.Stock
		}
	}

	return items, nil
}

func (s *Server) marketIndex() (*mover, error) {
	var index models.Stock
	err := s.db.Where("kind = ?", models.KindIndex).Order("stock_id").First(&index).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}

	summaries, err := s.market.Summaries([]uint{index.StockID}, market.SummaryOptions{Sparkline: sparklinePoints})
	if err != nil {
		return nil, err
	}

	return &mover{Stock: index, Summary: summaries[index.StockID]}, nil
}

func (s *Server) movers() ([]mover, []mover, *models.Date, *models.Date, error) {
	var stocks []models.Stock
	if err := s.db.Where("kind = ?", models.KindStock).Order("ticker").Find(&stocks).Error; err != nil {
		return nil, nil, nil, nil, err
	}

	ids := make([]uint, len(stocks))
	for i, stock := range stocks {
		ids[i] = stock.StockID
	}

	var dates []models.Date
	if err := s.db.Model(&models.StockPrice{}).Where("stock_id IN ?", ids).Group("stock_id").Pluck("MAX(price_date)", &dates).Error; err != nil {
		return nil, nil, nil, nil, err
	}

	gainers, losers := []mover{}, []mover{}
	if len(dates) == 0 {
		return gainers, losers, nil, nil, nil
	}

	sort.Slice(dates, func(i, j int) bool { return dates[i].After(dates[j].Time) })
	lastDate, date := &dates[0], &dates[(len(dates)-1)/2]

	summaries, err := s.market.Summaries(ids, market.SummaryOptions{AsOf: date, Sparkline: sparklinePoints})
	if err != nil {
		return nil, nil, nil, nil, err
	}

	ranked := make([]mover, 0, len(stocks))
	for _, stock := range stocks {
		if summary := summaries[stock.StockID]; onDate(summary, date) {
			ranked = append(ranked, mover{Stock: stock, Summary: summary})
		}
	}

	sort.SliceStable(ranked, func(i, j int) bool { return *ranked[i].Summary.ChangePct > *ranked[j].Summary.ChangePct })

	for _, item := range ranked {
		if *item.Summary.ChangePct > 0 && len(gainers) < dashboardMovers {
			gainers = append(gainers, item)
		}
	}

	for i := len(ranked) - 1; i >= 0; i-- {
		if *ranked[i].Summary.ChangePct < 0 && len(losers) < dashboardMovers {
			losers = append(losers, ranked[i])
		}
	}

	return gainers, losers, lastDate, date, nil
}
