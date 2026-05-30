## 1. 架构设计

```mermaid
flowchart TD
    subgraph Frontend["前端 - 原生 HTML/CSS/JS"]
        A["index.html"] --> B["app.js 路由与渲染"]
        B --> C["Fetch API 调用后端"]
    end
    subgraph Backend["后端 - Python 标准库"]
        D["server.py HTTP服务器"] --> E["路由分发"]
        E --> F["API处理函数"]
        F --> G["SQLite数据库操作"]
    end
    C -->|"HTTP Request"| D
    D -->|"HTTP Response"| C
    G --> H["werewolf.db"]
```

## 2. 技术说明

- **前端**：原生 HTML5 + CSS3 + JavaScript（ES6+），无框架依赖
- **后端**：Python 3 标准库（http.server + sqlite3 + json），无第三方包
- **数据库**：SQLite 3，单文件 `werewolf.db`
- **端口**：localhost:4600
- **启动方式**：`python server.py`

## 3. 路由定义

| 路由 | 用途 |
|------|------|
| `/` | 主页面（index.html） |
| `/api/players` GET | 获取所有玩家列表 |
| `/api/players` POST | 新增玩家 |
| `/api/players/{id}` DELETE | 删除玩家 |
| `/api/games` GET | 获取所有局记录（含角色分配） |
| `/api/games` POST | 新增局记录（含角色分配） |
| `/api/games/{id}` GET | 获取单局详情 |
| `/api/games/{id}` DELETE | 删除局记录 |
| `/api/stats/winrate?player_id=X` GET | 查询某玩家各角色胜率 |
| `/api/stats/activity?year=X&month=X` GET | 查询某月活跃度Top5 |

## 4. API定义

### 4.1 玩家相关

**POST /api/players**
```json
// 请求
{ "nickname": "夜行者" }
// 响应
{ "id": 1, "nickname": "夜行者", "join_date": "2026-05-30" }
```

**GET /api/players**
```json
// 响应
[
  { "id": 1, "nickname": "夜行者", "join_date": "2026-05-30" }
]
```

**DELETE /api/players/{id}**
```json
// 响应
{ "success": true }
```

### 4.2 局记录相关

**POST /api/games**
```json
// 请求
{
  "date": "2026-05-30",
  "player_count": 9,
  "winner": "werewolf",
  "summary": "3狼6民",
  "players": [
    { "player_id": 1, "role": "werewolf", "survival": "survived", "is_mvp": true },
    { "player_id": 2, "role": "villager", "survival": "mid_out", "is_mvp": false }
  ]
}
// 响应
{ "id": 1, "date": "2026-05-30", "player_count": 9, "winner": "werewolf", "summary": "3狼6民" }
```

**GET /api/games**
```json
// 响应
[
  {
    "id": 1,
    "date": "2026-05-30",
    "player_count": 9,
    "winner": "werewolf",
    "summary": "3狼6民",
    "players": [
      { "player_id": 1, "nickname": "夜行者", "role": "werewolf", "survival": "survived", "is_mvp": true }
    ]
  }
]
```

### 4.3 统计相关

**GET /api/stats/winrate?player_id=1**
```json
// 响应
{
  "player_id": 1,
  "nickname": "夜行者",
  "roles": [
    { "role": "werewolf", "total": 5, "wins": 3, "win_rate": 60.0 },
    { "role": "villager", "total": 8, "wins": 4, "win_rate": 50.0 }
  ]
}
```

**GET /api/stats/activity?year=2026&month=5**
```json
// 响应
[
  { "player_id": 1, "nickname": "夜行者", "game_count": 12 },
  { "player_id": 2, "nickname": "月光", "game_count": 10 }
]
```

### 4.4 枚举值定义

**角色 (role)**：
- `werewolf` - 狼人
- `villager` - 村民
- `seer` - 预言家
- `witch` - 女巫
- `hunter` - 猎人
- `guard` - 守卫

**存活情况 (survival)**：
- `first_death` - 第一轮死
- `mid_out` - 中途出局
- `survived` - 存活到天亮

**胜利阵营 (winner)**：
- `werewolf` - 狼人
- `good` - 好人

## 5. 服务器架构图

```mermaid
flowchart TD
    A["HTTP请求"] --> B["WerewolfHandler.handle_request"]
    B --> C{"路由匹配"}
    C -->|"/api/players"| D["PlayersHandler"]
    C -->|"/api/games"| E["GamesHandler"]
    C -->|"/api/stats"| F["StatsHandler"]
    C -->|"静态文件"| G["StaticFileHandler"]
    D --> H["Database.execute"]
    E --> H
    F --> H
    H --> I["werewolf.db"]
```

## 6. 数据模型

### 6.1 数据模型定义

```mermaid
erDiagram
    Player {
        int id PK
        text nickname
        text join_date
    }
    Game {
        int id PK
        text date
        int player_count
        text winner
        text summary
    }
    GamePlayer {
        int id PK
        int game_id FK
        int player_id FK
        text role
        text survival
        int is_mvp
    }
    Player ||--o{ GamePlayer : "participates"
    Game ||--o{ GamePlayer : "includes"
```

### 6.2 数据定义语言

```sql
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
    role TEXT NOT NULL CHECK(role IN ('werewolf', 'villager', 'seer', 'witch', 'hunter', 'guard')),
    survival TEXT NOT NULL CHECK(survival IN ('first_death', 'mid_out', 'survived')),
    is_mvp INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE,
    FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_game_players_game ON game_players(game_id);
CREATE INDEX IF NOT EXISTS idx_game_players_player ON game_players(player_id);
CREATE INDEX IF NOT EXISTS idx_games_date ON games(date);
```
