package httpapi

import (
	"log"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ranggaacihuy/zainsaham/backend/internal/analysis"
	"github.com/ranggaacihuy/zainsaham/backend/internal/config"
	"github.com/ranggaacihuy/zainsaham/backend/internal/market"
	"gorm.io/gorm"
)

type Server struct {
	db              *gorm.DB
	cfg             config.App
	market          *market.Service
	analysis        *analysis.Service
	intradayLimiter *rateLimiter
	loginLimiter    *rateLimiter
}

func NewServer(db *gorm.DB, cfg config.App, marketService *market.Service, analysisService *analysis.Service) *Server {
	registerValidation()

	return &Server{
		db:              db,
		cfg:             cfg,
		market:          marketService,
		analysis:        analysisService,
		intradayLimiter: newRateLimiter(45, time.Minute),
		loginLimiter:    newRateLimiter(10, 15*time.Minute),
	}
}

func (s *Server) Router() *gin.Engine {
	router := gin.New()
	router.HandleMethodNotAllowed = true
	router.RemoteIPHeaders = []string{"X-Real-IP"}
	_ = router.SetTrustedProxies([]string{"127.0.0.1", "::1", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"})

	if gin.Mode() != gin.TestMode {
		router.Use(gin.Logger())
	}

	router.Use(gin.CustomRecovery(func(c *gin.Context, recovered any) {
		log.Printf("panic: %v", recovered)
		fail(c, http.StatusInternalServerError, "Terjadi kesalahan pada server.")
	}))
	router.Use(cors(s.cfg.CORSOrigins))

	router.NoRoute(func(c *gin.Context) { fail(c, http.StatusNotFound, "Endpoint tidak ditemukan.") })
	router.NoMethod(func(c *gin.Context) { fail(c, http.StatusMethodNotAllowed, "Metode tidak diizinkan.") })

	router.GET("/up", func(c *gin.Context) { c.JSON(http.StatusOK, gin.H{"status": "ok"}) })

	api := router.Group("/api")
	api.POST("/register", s.register)
	api.POST("/login", s.login)

	api.GET("/stocks", s.listStocks)
	api.GET("/compare", s.compareStocks)
	api.GET("/stocks/:stockId", s.showStock)
	api.GET("/stocks/:stockId/prices", s.stockPrices)
	api.GET("/stocks/:stockId/indicators", s.stockIndicators)
	api.GET("/stocks/:stockId/fundamentals", s.stockFundamentals)
	api.GET("/stocks/:stockId/news", s.stockNews)

	private := api.Group("", s.requireAuth)
	private.GET("/stocks/:stockId/quote", s.rateLimitIntraday, s.stockQuote)
	private.GET("/stocks/:stockId/intraday", s.rateLimitIntraday, s.stockIntraday)
	private.GET("/me", s.me)
	private.POST("/logout", s.logout)
	private.PUT("/profile", s.updateProfile)
	private.DELETE("/profile", s.deleteProfile)

	private.GET("/dashboard", s.dashboard)

	private.GET("/users/:userId/watchlist", s.listWatchlist)
	private.POST("/watchlists", s.addToWatchlist)
	private.DELETE("/watchlists/:watchlistId", s.removeFromWatchlist)

	private.POST("/ai-analysis", s.createAnalysis)

	private.POST("/ai-chat", s.chat)
	private.GET("/ai-chat/:sessionId/messages", s.chatMessages)

	private.GET("/ai-sessions", s.listSessions)
	private.GET("/ai-sessions/:sessionId", s.showSession)
	private.DELETE("/ai-sessions/:sessionId", s.deleteSession)

	return router

}
