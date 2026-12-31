package main

import (
	"fmt"
	"os"
	"strconv"
	"strings"
)

const waitPIDFlag = "--wait-pid="

func parseWaitPID(args []string) int {
	for _, arg := range args {
		if !strings.HasPrefix(arg, waitPIDFlag) {
			continue
		}
		raw := strings.TrimPrefix(arg, waitPIDFlag)
		pid, err := strconv.Atoi(strings.TrimSpace(raw))
		if err == nil && pid > 0 {
			return pid
		}
	}
	return 0
}

func relaunchFlag() string {
	return fmt.Sprintf("%s%d", waitPIDFlag, os.Getpid())
}

func trayNotificationCopy(lang string) (title, body string) {
	title = "GitCheckCommits"
	switch strings.ToLower(strings.TrimSpace(lang)) {
	case "ru":
		return title, "Приложение продолжает работать в трее. Нажмите на иконку в трее или запустите его снова, чтобы открыть."
	case "es":
		return title, "Sigue ejecutándose en la bandeja del sistema. Haz clic en el icono o vuelve a abrir la app para restaurarla."
	case "zh":
		return title, "应用仍在系统托盘中运行。点击托盘图标或重新启动应用即可恢复窗口。"
	default:
		return title, "Still running in the system tray. Click the tray icon or relaunch the app to reopen."
	}
}
