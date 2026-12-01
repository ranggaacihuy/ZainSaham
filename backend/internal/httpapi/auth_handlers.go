package httpapi

import (
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/ranggaacihuy/zainsaham/backend/internal/auth"
	"github.com/ranggaacihuy/zainsaham/backend/internal/models"
	"gorm.io/gorm"
)

type registerRequest struct {
	Name                 string `json:"name" binding:"required,max=100"`
	Email                string `json:"email" binding:"required,email,max=150"`
	Password             string `json:"password" binding:"required,min=8,max=72,strong_password"`
	PasswordConfirmation string `json:"password_confirmation" binding:"required,eqfield=Password"`
}

type loginRequest struct {
	Email    string `json:"email" binding:"required,email"`
	Password string `json:"password" binding:"required"`
}

func (s *Server) register(c *gin.Context) {
	var req registerRequest
	if !bind(c, &req) {
		return
	}

	email := strings.ToLower(strings.TrimSpace(req.Email))

	hash, err := auth.HashPassword(req.Password, s.cfg.BcryptCost)
	if err != nil {
		serverError(c, err)
		return
	}

	user := models.User{Name: strings.TrimSpace(req.Name), Email: email, PasswordHash: hash}
	if err := s.db.Create(&user).Error; errors.Is(err, gorm.ErrDuplicatedKey) {
		validationError(c, "email", "Email sudah terdaftar.")
		return
	} else if err != nil {
		serverError(c, err)
		return
	}

	token, err := auth.IssueToken(s.db, &user)
	if err != nil {
		serverError(c, err)
		return
	}

	respond(c, http.StatusCreated, "Pendaftaran akun berhasil.", gin.H{"user": user, "token": token})
}

func (s *Server) login(c *gin.Context) {
	var req loginRequest
	if !bind(c, &req) {
		return
	}

	email := strings.ToLower(strings.TrimSpace(req.Email))
	key, now := "login:"+c.ClientIP()+":"+email, time.Now()
	if s.loginLimiter.blocked(key, now) {
		fail(c, http.StatusTooManyRequests, "Terlalu banyak percobaan masuk. Coba lagi dalam 15 menit.")
		return
	}

	var user models.User
	err := s.db.Where("email = ?", email).First(&user).Error
	if err != nil || !auth.CheckPassword(user.PasswordHash, req.Password) {
		s.loginLimiter.allow(key, now)
		fail(c, http.StatusUnauthorized, "Email atau kata sandi salah.")
		return
	}
	s.loginLimiter.reset(key)

	token, err := auth.IssueToken(s.db, &user)
	if err != nil {
		serverError(c, err)
		return
	}

	respond(c, http.StatusOK, "Berhasil masuk.", gin.H{"user": user, "token": token})
}

func (s *Server) me(c *gin.Context) {
	ok(c, currentUser(c))
}

func (s *Server) logout(c *gin.Context) {
	if err := auth.Revoke(s.db, currentToken(c)); err != nil {
		serverError(c, err)
		return
	}

	respond(c, http.StatusOK, "Berhasil keluar.", nil)
}
