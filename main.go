package main

import (
	"embed"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"runtime"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
	"github.com/wailsapp/wails/v3/pkg/icons"
	"github.com/wailsapp/wails/v3/pkg/services/notifications"

	"github.com/krl76/GitCheckCommits/internal/logging"
	"github.com/krl76/GitCheckCommits/internal/windowstate"
)

const contentSecurityPolicy = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"

func withCSP(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Security-Policy", contentSecurityPolicy)
		next.ServeHTTP(w, r)
	})
}

//go:embed all:frontend/dist
var assets embed.FS

//go:embed build/appicon.png
var appIcon []byte

func main() {
	waitForRelaunchParent(os.Args[1:])

	cfgDir, err := os.UserConfigDir()
	if err != nil {
		cfgDir = "."
	}
	if _, err := logging.Setup(filepath.Join(cfgDir, "GitCheckCommits", "logs")); err != nil {
		slog.Warn("failed to initialize file logging", "error", err)
	}
	slog.Info("starting GitCheckCommits")

	appSvc := NewApp()
	notifier := notifications.New()
	var window *application.WebviewWindow
	notifier.OnNotificationResponse(func(notifications.NotificationResult) {
		showWindow(window)
	})

	windowWidth, windowHeight := 1360, 880
	saved, hasSaved := windowstate.Load(filepath.Join(cfgDir, "GitCheckCommits", "window-state.json"))
	if hasSaved {
		windowWidth, windowHeight = saved.Width, saved.Height
	}

	wailsApp := application.New(application.Options{
		Name:        "GitCheckCommits",
		Description: "Git repository analytics, contributor insights and team activity reports",
		Icon:        appIcon,
		Services: []application.Service{
			application.NewService(appSvc),
			application.NewService(notifier),
		},
		Assets: application.AssetOptions{
			Handler: application.AssetFileServerFS(assets),
			Middleware: func(next http.Handler) http.Handler {
				return withCSP(next)
			},
		},
		SingleInstance: &application.SingleInstanceOptions{
			UniqueID: "com.krl76.gitcheckcommits",
			OnSecondInstanceLaunch: func(application.SecondInstanceData) {
				showWindow(window)
			},
		},
		Mac: application.MacOptions{
			ApplicationShouldTerminateAfterLastWindowClosed: false,
		},
	})

	windowOpts := application.WebviewWindowOptions{
		Title:            "GitCheckCommits",
		Width:            windowWidth,
		Height:           windowHeight,
		MinWidth:         960,
		MinHeight:        640,
		BackgroundColour: application.NewRGB(13, 17, 23),
		URL:              "/",
	}
	if hasSaved {
		windowOpts.InitialPosition = application.WindowXY
		windowOpts.X = saved.X
		windowOpts.Y = saved.Y
	}
	window = wailsApp.Window.NewWithOptions(windowOpts)

	window.RegisterHook(events.Common.WindowClosing, func(e *application.WindowEvent) {
		appSvc.saveWindowState(window)
		if !isAppQuitting() {
			window.Hide()
			e.Cancel()
			title, body := trayNotificationCopy(appSvc.currentLanguage())
			go func() {
				if err := notifier.SendNotification(notifications.NotificationOptions{
					ID:    "tray-minimized",
					Title: title,
					Body:  body,
					Sound: &notifications.NotificationSound{Silent: true},
				}); err != nil {
					slog.Warn("failed to send tray notification", "error", err)
				}
			}()
		}
	})

	tray := wailsApp.SystemTray.New()
	if runtime.GOOS == "darwin" {
		tray.SetTemplateIcon(icons.SystrayMacTemplate)
	} else {
		tray.SetIcon(appIcon)
	}
	tray.SetTooltip("GitCheckCommits")
	menu := wailsApp.NewMenu()
	menu.Add("Open GitCheckCommits").OnClick(func(*application.Context) {
		showWindow(window)
	})
	menu.Add("Sync all repositories").OnClick(func(*application.Context) {
		go appSvc.syncAllRepos(appSvc.lifecycleCtx())
	})
	menu.AddSeparator()
	menu.Add("Quit GitCheckCommits").OnClick(func(*application.Context) {
		quitApplication()
	})
	tray.SetMenu(menu)
	tray.OnClick(func() {
		showWindow(window)
	})

	if err := wailsApp.Run(); err != nil {
		slog.Error("wails application exited with error", "error", err)
		os.Exit(1)
	}
}
