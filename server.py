import http.server
import json
import os
import re
import sqlite3
import urllib.parse
from datetime import datetime

DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "werewolf.db")
STATIC_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")
PORT = 4600

ROLE_MAP = {
    "werewolf": "狼人",
    "villager": "村民",
    "seer": "预言家",
    "witch": "女巫",
    "hunter": "猎人",
    "guard": "守卫",
}

SURVIVAL_MAP = {
    "first_death": "第一轮死",
    "mid_out": "中途出局",
    "survived": "存活到天亮",
}

WINNER_MAP = {
    "werewolf": "狼人",
    "good": "好人",
}


VALID_ROLES = set(ROLE_MAP.keys())
VALID_SURVIVALS = set(SURVIVAL_MAP.keys())
VALID_WINNERS = set(WINNER_MAP.keys())


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db():
    conn = get_db()
    conn.executescript("""
        CREATE TABLE IF NOT EXISTS players (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nickname TEXT NOT NULL UNIQUE,
            join_date TEXT NOT NULL DEFAULT (DATE('now'))
        );
        CREATE TABLE IF NOT EXISTS games (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            date TEXT NOT NULL,
            player_count INTEGER NOT NULL,
            winner TEXT NOT NULL CHECK(winner IN ('werewolf', 'good')),
            summary TEXT DEFAULT ''
        );
        CREATE TABLE IF NOT EXISTS game_players (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            game_id INTEGER NOT NULL,
            player_id INTEGER NOT NULL,
            role TEXT NOT NULL CHECK(role IN ('werewolf','villager','seer','witch','hunter','guard')),
            survival TEXT NOT NULL CHECK(survival IN ('first_death','mid_out','survived')),
            is_mvp INTEGER NOT NULL DEFAULT 0,
            FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE,
            FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE,
            UNIQUE(game_id, player_id)
        );
        CREATE INDEX IF NOT EXISTS idx_game_players_game ON game_players(game_id);
        CREATE INDEX IF NOT EXISTS idx_game_players_player ON game_players(player_id);
        CREATE INDEX IF NOT EXISTS idx_games_date ON games(date);
    """)
    conn.commit()
    conn.close()


def json_response(handler, data, status=200):
    body = json.dumps(data, ensure_ascii=False).encode("utf-8")
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    handler.send_header("Content-Length", len(body))
    handler.send_header("Access-Control-Allow-Origin", "*")
    handler.end_headers()
    handler.wfile.write(body)


def read_body(handler):
    length = int(handler.headers.get("Content-Length", 0))
    if length == 0:
        return {}
    raw = handler.rfile.read(length)
    return json.loads(raw.decode("utf-8"))


def parse_query(url):
    parsed = urllib.parse.urlparse(url)
    return dict(urllib.parse.parse_qsl(parsed.query))


class WerewolfHandler(http.server.BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,DELETE,OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self):
        path = urllib.parse.urlparse(self.path).path
        if path == "/" or path == "":
            self._serve_file("/index.html")
        elif path.startswith("/api/"):
            self._handle_api_get(path)
        else:
            self._serve_file(path)

    def do_POST(self):
        path = urllib.parse.urlparse(self.path).path
        if path.startswith("/api/"):
            self._handle_api_post(path)
        else:
            self.send_error(404)

    def do_DELETE(self):
        path = urllib.parse.urlparse(self.path).path
        if path.startswith("/api/"):
            self._handle_api_delete(path)
        else:
            self.send_error(404)

    def _serve_file(self, path):
        if path == "/":
            path = "/index.html"
        filepath = os.path.join(STATIC_DIR, path.lstrip("/"))
        if not os.path.isfile(filepath):
            self.send_error(404)
            return
        ext = os.path.splitext(filepath)[1].lower()
        types = {
            ".html": "text/html; charset=utf-8",
            ".css": "text/css; charset=utf-8",
            ".js": "application/javascript; charset=utf-8",
            ".png": "image/png",
            ".jpg": "image/jpeg",
            ".svg": "image/svg+xml",
            ".ico": "image/x-icon",
        }
        ctype = types.get(ext, "application/octet-stream")
        with open(filepath, "rb") as f:
            data = f.read()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", len(data))
        self.end_headers()
        self.wfile.write(data)

    def _handle_api_get(self, path):
        conn = get_db()
        try:
            if path == "/api/players":
                rows = conn.execute("SELECT id, nickname, join_date FROM players ORDER BY id").fetchall()
                json_response(self, [dict(r) for r in rows])

            elif path == "/api/games":
                games = conn.execute("SELECT id, date, player_count, winner, summary FROM games ORDER BY date DESC, id DESC").fetchall()
                result = []
                for g in games:
                    gd = dict(g)
                    gd["winner_label"] = WINNER_MAP.get(gd["winner"], gd["winner"])
                    players = conn.execute(
                        "SELECT gp.player_id, p.nickname, gp.role, gp.survival, gp.is_mvp "
                        "FROM game_players gp JOIN players p ON gp.player_id = p.id "
                        "WHERE gp.game_id = ? ORDER BY gp.id",
                        (g["id"],),
                    ).fetchall()
                    gd["players"] = [dict(p) for p in players]
                    result.append(gd)
                json_response(self, result)

            elif re.match(r"^/api/games/\d+$", path):
                gid = int(path.split("/")[-1])
                g = conn.execute("SELECT id, date, player_count, winner, summary FROM games WHERE id = ?", (gid,)).fetchone()
                if not g:
                    json_response(self, {"error": "not found"}, 404)
                    return
                gd = dict(g)
                gd["winner_label"] = WINNER_MAP.get(gd["winner"], gd["winner"])
                players = conn.execute(
                    "SELECT gp.player_id, p.nickname, gp.role, gp.survival, gp.is_mvp "
                    "FROM game_players gp JOIN players p ON gp.player_id = p.id "
                    "WHERE gp.game_id = ? ORDER BY gp.id",
                    (gid,),
                ).fetchall()
                gd["players"] = [dict(p) for p in players]
                json_response(self, gd)

            elif path.startswith("/api/stats/winrate"):
                qs = parse_query(self.path)
                pid = qs.get("player_id")
                if not pid:
                    json_response(self, {"error": "player_id required"}, 400)
                    return
                player = conn.execute("SELECT id, nickname FROM players WHERE id = ?", (pid,)).fetchone()
                if not player:
                    json_response(self, {"error": "player not found"}, 404)
                    return
                rows = conn.execute(
                    "SELECT gp.role, "
                    "COUNT(*) as total, "
                    "SUM(CASE WHEN ((g.winner = 'werewolf' AND gp.role = 'werewolf') OR (g.winner = 'good' AND gp.role != 'werewolf')) THEN 1 ELSE 0 END) as wins "
                    "FROM game_players gp JOIN games g ON gp.game_id = g.id "
                    "WHERE gp.player_id = ? GROUP BY gp.role ORDER BY total DESC",
                    (pid,),
                ).fetchall()
                if not rows:
                    json_response(self, {
                        "player_id": player["id"],
                        "nickname": player["nickname"],
                        "roles": [],
                        "message": "暂无记录",
                    })
                    return
                roles = []
                for r in rows:
                    total = r["total"]
                    wins = r["wins"]
                    roles.append({
                        "role": r["role"],
                        "role_label": ROLE_MAP.get(r["role"], r["role"]),
                        "total": total,
                        "wins": wins,
                        "losses": total - wins,
                        "win_rate": round(wins / total * 100, 1) if total > 0 else 0,
                    })
                json_response(self, {
                    "player_id": player["id"],
                    "nickname": player["nickname"],
                    "roles": roles,
                })

            elif path.startswith("/api/stats/activity"):
                qs = parse_query(self.path)
                year = qs.get("year", str(datetime.now().year))
                month = qs.get("month", str(datetime.now().month).zfill(2)).zfill(2)
                rows = conn.execute(
                    "SELECT gp.player_id, p.nickname, COUNT(DISTINCT gp.game_id) as game_count "
                    "FROM game_players gp "
                    "JOIN players p ON gp.player_id = p.id "
                    "JOIN games g ON gp.game_id = g.id "
                    "WHERE strftime('%Y', g.date) = ? AND strftime('%m', g.date) = ? "
                    "GROUP BY gp.player_id ORDER BY game_count DESC LIMIT 5",
                    (year, month),
                ).fetchall()
                json_response(self, [dict(r) for r in rows])

            else:
                json_response(self, {"error": "not found"}, 404)
        finally:
            conn.close()

    def _handle_api_post(self, path):
        conn = get_db()
        try:
            body = read_body(self)
            if path == "/api/players":
                nickname = body.get("nickname", "").strip()
                if not nickname:
                    json_response(self, {"error": "nickname required"}, 400)
                    return
                try:
                    cur = conn.execute("INSERT INTO players (nickname) VALUES (?)", (nickname,))
                    conn.commit()
                    row = conn.execute("SELECT id, nickname, join_date FROM players WHERE id = ?", (cur.lastrowid,)).fetchone()
                    json_response(self, dict(row), 201)
                except sqlite3.IntegrityError:
                    json_response(self, {"error": "昵称已存在"}, 400)

            elif path == "/api/games":
                date = body.get("date", "").strip()
                player_count = body.get("player_count")
                winner = body.get("winner", "").strip()
                summary = body.get("summary", "").strip()
                players = body.get("players", [])
                if not date or not player_count or not winner:
                    json_response(self, {"error": "date, player_count, winner required"}, 400)
                    return
                if winner not in VALID_WINNERS:
                    json_response(self, {"error": f"winner 必须为 {', '.join(VALID_WINNERS)}"}, 400)
                    return
                for p in players:
                    if p.get("role") not in VALID_ROLES:
                        json_response(self, {"error": f"role 必须为 {', '.join(VALID_ROLES)}，收到: {p.get('role')}"}, 400)
                        return
                    if p.get("survival") not in VALID_SURVIVALS:
                        json_response(self, {"error": f"survival 必须为 {', '.join(VALID_SURVIVALS)}，收到: {p.get('survival')}"}, 400)
                        return
                player_ids = [p["player_id"] for p in players]
                if len(player_ids) != len(set(player_ids)):
                    json_response(self, {"error": "同一局中不能有重复玩家"}, 400)
                    return
                try:
                    cur = conn.execute(
                        "INSERT INTO games (date, player_count, winner, summary) VALUES (?, ?, ?, ?)",
                        (date, int(player_count), winner, summary),
                    )
                    game_id = cur.lastrowid
                    for p in players:
                        conn.execute(
                            "INSERT INTO game_players (game_id, player_id, role, survival, is_mvp) VALUES (?, ?, ?, ?, ?)",
                            (game_id, int(p["player_id"]), p["role"], p["survival"], 1 if p.get("is_mvp") else 0),
                        )
                    conn.commit()
                    row = conn.execute("SELECT id, date, player_count, winner, summary FROM games WHERE id = ?", (game_id,)).fetchone()
                    gd = dict(row)
                    gd["winner_label"] = WINNER_MAP.get(gd["winner"], gd["winner"])
                    json_response(self, gd, 201)
                except sqlite3.IntegrityError as e:
                    conn.rollback()
                    if "UNIQUE constraint" in str(e):
                        json_response(self, {"error": "同一局中不能有重复玩家"}, 400)
                    else:
                        json_response(self, {"error": str(e)}, 400)

            else:
                json_response(self, {"error": "not found"}, 404)
        finally:
            conn.close()

    def _handle_api_delete(self, path):
        conn = get_db()
        try:
            m = re.match(r"^/api/players/(\d+)$", path)
            if m:
                pid = int(m.group(1))
                conn.execute("DELETE FROM players WHERE id = ?", (pid,))
                conn.commit()
                json_response(self, {"success": True})
                return

            m = re.match(r"^/api/games/(\d+)$", path)
            if m:
                gid = int(m.group(1))
                conn.execute("DELETE FROM games WHERE id = ?", (gid,))
                conn.commit()
                json_response(self, {"success": True})
                return

            json_response(self, {"error": "not found"}, 404)
        finally:
            conn.close()


def main():
    init_db()
    server = http.server.HTTPServer(("0.0.0.0", PORT), WerewolfHandler)
    print(f"🐺 狼人杀局记录工具已启动 → http://localhost:{PORT}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n服务已停止")
        server.server_close()


if __name__ == "__main__":
    main()
