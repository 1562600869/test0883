(function () {
    var ROLE_MAP = {
        werewolf: "狼人",
        villager: "村民",
        seer: "预言家",
        witch: "女巫",
        hunter: "猎人",
        guard: "守卫",
    };
    var SURVIVAL_MAP = {
        first_death: "第一轮死",
        mid_out: "中途出局",
        survived: "存活到天亮",
    };
    var AVATARS = ["🐺", "🧙", "🏹", "🗡️", "🛡️", "👤", "🌙", "⭐"];

    var currentPage = "players";
    var allPlayers = [];
    var cachedGames = [];

    function $(sel) {
        return document.querySelector(sel);
    }
    function $$(sel) {
        return document.querySelectorAll(sel);
    }

    function api(method, path, body) {
        var opts = {
            method: method,
            headers: { "Content-Type": "application/json" },
        };
        if (body !== undefined) {
            opts.body = JSON.stringify(body);
        }
        return fetch(path, opts).then(function (r) {
            return r.json().then(function (d) {
                if (!r.ok) throw new Error(d.error || "请求失败");
                return d;
            });
        });
    }

    function toast(msg, type) {
        var el = document.createElement("div");
        el.className = "toast toast-" + (type || "success");
        el.textContent = msg;
        document.body.appendChild(el);
        setTimeout(function () {
            el.remove();
        }, 2500);
    }

    function showPage(name) {
        currentPage = name;
        $$(".page").forEach(function (p) {
            p.classList.add("hidden");
        });
        var page = $("#page-" + name);
        if (page) page.classList.remove("hidden");

        $$(".nav-item").forEach(function (n) {
            n.classList.toggle("active", n.dataset.page === name);
        });

        if (name === "players") loadPlayers();
        else if (name === "games") loadGames();
        else if (name === "winrate") {
            loadPlayerOptions();
            onWinratePlayerChange();
        } else if (name === "activity") {
            initActivityMonth();
            loadActivity();
        }
    }

    function loadPlayers() {
        api("GET", "/api/players")
            .then(function (data) {
                allPlayers = data;
                renderPlayers(data);
            })
            .catch(function (e) {
                toast(e.message, "error");
            });
    }

    function renderPlayers(players) {
        var grid = $("#playerGrid");
        var empty = $("#emptyPlayers");
        if (!players.length) {
            grid.innerHTML = "";
            empty.classList.remove("hidden");
            empty.style.display = "";
            return;
        }
        empty.style.display = "none";
        grid.innerHTML = players
            .map(function (p) {
                var avatar = AVATARS[p.id % AVATARS.length];
                return (
                    '<div class="player-card" data-id="' +
                    p.id +
                    '">' +
                    '<button class="player-delete" data-id="' +
                    p.id +
                    '" title="删除">✕</button>' +
                    '<div class="player-avatar">' +
                    avatar +
                    "</div>" +
                    '<div class="player-nickname">' +
                    escHtml(p.nickname) +
                    "</div>" +
                    '<div class="player-join-date">加入于 ' +
                    escHtml(p.join_date) +
                    "</div>" +
                    "</div>"
                );
            })
            .join("");
    }

    function escHtml(s) {
        var d = document.createElement("div");
        d.textContent = s;
        return d.innerHTML;
    }

    function deletePlayer(id) {
        if (!confirm("确定删除该玩家？关联的局记录中该玩家数据也将被删除。")) return;
        api("DELETE", "/api/players/" + id)
            .then(function () {
                toast("玩家已删除");
                loadPlayers();
            })
            .catch(function (e) {
                toast(e.message, "error");
            });
    }

    function showAddPlayerModal() {
        openModal("新增玩家", renderAddPlayerForm());
    }

    function renderAddPlayerForm() {
        return (
            '<div class="form-group">' +
            '<label class="form-label">昵称</label>' +
            '<input type="text" class="form-input" id="inputNickname" placeholder="输入玩家昵称" autocomplete="off">' +
            "</div>" +
            '<div class="form-actions">' +
            '<button class="btn btn-ghost" id="btnCancelModal">取消</button>' +
            '<button class="btn btn-primary" id="btnSubmitPlayer">确认添加</button>' +
            "</div>"
        );
    }

    function submitPlayer() {
        var nickname = $("#inputNickname").value.trim();
        if (!nickname) {
            toast("请输入昵称", "error");
            return;
        }
        api("POST", "/api/players", { nickname: nickname })
            .then(function () {
                toast("玩家添加成功");
                closeModal();
                loadPlayers();
            })
            .catch(function (e) {
                toast(e.message, "error");
            });
    }

    function loadGames() {
        api("GET", "/api/games")
            .then(function (data) {
                cachedGames = data;
                renderGames(data);
            })
            .catch(function (e) {
                toast(e.message, "error");
            });
    }

    function renderGames(games) {
        var list = $("#gameList");
        var empty = $("#emptyGames");
        if (!games.length) {
            list.innerHTML = "";
            empty.style.display = "";
            return;
        }
        empty.style.display = "none";
        list.innerHTML = games
            .map(function (g) {
                var wClass = g.winner === "werewolf" ? "winner-werewolf" : "winner-good";
                var wLabel = g.winner === "werewolf" ? "🐺 狼人胜利" : "👤 好人胜利";
                return (
                    '<div class="game-card" data-id="' +
                    g.id +
                    '">' +
                    '<div class="game-header" data-id="' +
                    g.id +
                    '">' +
                    '<div class="game-date-badge">' +
                    escHtml(g.date) +
                    "</div>" +
                    '<div class="game-info">' +
                    '<div class="game-summary-text">' +
                    (g.summary ? escHtml(g.summary) : "第 " + g.id + " 局") +
                    "</div>" +
                    '<div class="game-meta">' +
                    "<span>" +
                    g.player_count +
                    "人局</span>" +
                    "</div>" +
                    "</div>" +
                    '<div class="game-winner-badge ' +
                    wClass +
                    '">' +
                    wLabel +
                    "</div>" +
                    '<button class="btn btn-danger btn-sm game-delete-btn" data-del-game="' +
                    g.id +
                    '">删除</button>' +
                    '<span class="game-expand-icon">▼</span>' +
                    "</div>" +
                    '<div class="game-detail">' +
                    '<div class="game-detail-inner">' +
                    renderGameDetailTable(g.players) +
                    "</div>" +
                    "</div>" +
                    "</div>"
                );
            })
            .join("");
    }

    function renderGameDetailTable(players) {
        if (!players || !players.length) return '<p style="color:var(--text-muted);font-size:13px;padding:8px 0;">暂无玩家数据</p>';
        var html =
            '<table class="game-detail-table"><thead><tr>' +
            "<th>玩家</th><th>角色</th><th>存活</th><th>MVP</th>" +
            "</tr></thead><tbody>";
        players.forEach(function (p) {
            var roleClass = "role-" + p.role;
            var survivalClass = "survival-" + p.survival;
            html +=
                "<tr>" +
                "<td>" +
                escHtml(p.nickname) +
                "</td>" +
                '<td><span class="role-tag ' +
                roleClass +
                '">' +
                (ROLE_MAP[p.role] || p.role) +
                "</span></td>" +
                '<td><span class="survival-tag ' +
                survivalClass +
                '">' +
                (SURVIVAL_MAP[p.survival] || p.survival) +
                "</span></td>" +
                "<td>" +
                (p.is_mvp ? '<span class="mvp-star">★</span>' : "—") +
                "</td>" +
                "</tr>";
        });
        html += "</tbody></table>";
        return html;
    }

    function toggleGameDetail(id) {
        var card = document.querySelector('.game-card[data-id="' + id + '"]');
        if (card) card.classList.toggle("expanded");
    }

    function deleteGame(id) {
        if (!confirm("确定删除该局记录？")) return;
        api("DELETE", "/api/games/" + id)
            .then(function () {
                toast("局记录已删除");
                loadGames();
            })
            .catch(function (e) {
                toast(e.message, "error");
            });
    }

    function showAddGameModal() {
        api("GET", "/api/players")
            .then(function (players) {
                allPlayers = players;
                openModal("新增局记录", renderAddGameForm(players));
            })
            .catch(function (e) {
                toast(e.message, "error");
            });
    }

    function renderAddGameForm(players) {
        var today = new Date().toISOString().slice(0, 10);
        var html =
            '<div class="form-row">' +
            '<div class="form-group">' +
            '<label class="form-label">日期</label>' +
            '<input type="date" class="form-input" id="inputGameDate" value="' +
            today +
            '">' +
            "</div>" +
            '<div class="form-group">' +
            '<label class="form-label">玩家人数</label>' +
            '<input type="number" class="form-input" id="inputPlayerCount" min="5" max="18" value="9">' +
            "</div>" +
            "</div>" +
            '<div class="form-group">' +
            '<label class="form-label">胜利阵营</label>' +
            '<div class="form-radio-group">' +
            '<label class="form-radio"><input type="radio" name="winner" value="werewolf" checked> 🐺 狼人</label>' +
            '<label class="form-radio"><input type="radio" name="winner" value="good"> 👤 好人</label>' +
            "</div>" +
            "</div>" +
            '<div class="form-group">' +
            '<label class="form-label">角色分配概要</label>' +
            '<input type="text" class="form-input" id="inputSummary" placeholder="例如：3狼6民">' +
            "</div>" +
            '<div class="form-group">' +
            '<label class="form-label">玩家角色分配</label>' +
            '<div id="playerEntries"></div>' +
            '<button class="btn-add-player-entry" id="btnAddPlayerEntry">+ 添加玩家</button>' +
            "</div>" +
            '<div class="form-actions">' +
            '<button class="btn btn-ghost" id="btnCancelModal">取消</button>' +
            '<button class="btn btn-primary" id="btnSubmitGame">提交记录</button>' +
            "</div>";
        return html;
    }

    function addPlayerEntry() {
        var container = $("#playerEntries");
        var idx = container.children.length;
        var options = allPlayers
            .map(function (p) {
                return '<option value="' + p.id + '">' + escHtml(p.nickname) + "</option>";
            })
            .join("");
        var roleOpts = Object.keys(ROLE_MAP)
            .map(function (k) {
                return '<option value="' + k + '">' + ROLE_MAP[k] + "</option>";
            })
            .join("");
        var survOpts = Object.keys(SURVIVAL_MAP)
            .map(function (k) {
                return '<option value="' + k + '">' + SURVIVAL_MAP[k] + "</option>";
            })
            .join("");

        var div = document.createElement("div");
        div.className = "player-entry";
        div.dataset.idx = idx;
        div.innerHTML =
            '<div class="player-entry-header">' +
            '<select class="entry-player" style="flex:1;padding:6px 10px;background:var(--bg-input);border:1px solid var(--border);border-radius:var(--radius);color:var(--text-primary);font-size:13px;">' +
            options +
            "</select>" +
            '<button class="player-entry-remove" title="移除">✕</button>' +
            "</div>" +
            '<div class="player-entry-fields">' +
            '<select class="entry-role">' +
            roleOpts +
            "</select>" +
            '<select class="entry-survival">' +
            survOpts +
            "</select>" +
            '<label class="mvp-check"><input type="checkbox" class="entry-mvp"> MVP</label>' +
            "</div>";
        container.appendChild(div);
    }

    function submitGame() {
        var date = $("#inputGameDate").value;
        var playerCount = parseInt($("#inputPlayerCount").value, 10);
        var winner = document.querySelector('input[name="winner"]:checked').value;
        var summary = $("#inputSummary").value.trim();

        if (!date) {
            toast("请选择日期", "error");
            return;
        }

        var entries = $$("#playerEntries .player-entry");
        var players = [];
        entries.forEach(function (el) {
            var playerId = el.querySelector(".entry-player").value;
            var role = el.querySelector(".entry-role").value;
            var survival = el.querySelector(".entry-survival").value;
            var isMvp = el.querySelector(".entry-mvp").checked;
            if (playerId) {
                players.push({
                    player_id: parseInt(playerId, 10),
                    role: role,
                    survival: survival,
                    is_mvp: isMvp,
                });
            }
        });

        if (!players.length) {
            toast("请至少添加一位玩家", "error");
            return;
        }

        api("POST", "/api/games", {
            date: date,
            player_count: playerCount || players.length,
            winner: winner,
            summary: summary,
            players: players,
        })
            .then(function () {
                toast("局记录添加成功");
                closeModal();
                loadGames();
            })
            .catch(function (e) {
                toast(e.message, "error");
            });
    }

    function loadPlayerOptions() {
        api("GET", "/api/players")
            .then(function (data) {
                allPlayers = data;
                var sel = $("#winratePlayer");
                var current = sel.value;
                sel.innerHTML = '<option value="">-- 选择玩家 --</option>';
                data.forEach(function (p) {
                    var opt = document.createElement("option");
                    opt.value = p.id;
                    opt.textContent = p.nickname;
                    sel.appendChild(opt);
                });
                if (current) sel.value = current;
            })
            .catch(function (e) {
                toast(e.message, "error");
            });
    }

    function onWinratePlayerChange() {
        var pid = $("#winratePlayer").value;
        var content = $("#winrateContent");
        var empty = $("#emptyWinrate");
        if (!pid) {
            content.innerHTML = "";
            empty.style.display = "";
            return;
        }
        empty.style.display = "none";
        api("GET", "/api/stats/winrate?player_id=" + pid)
            .then(function (data) {
                renderWinrate(data);
            })
            .catch(function (e) {
                toast(e.message, "error");
            });
    }

    function renderWinrate(data) {
        var content = $("#winrateContent");
        var empty = $("#emptyWinrate");
        if (!data.roles || !data.roles.length) {
            content.innerHTML = "";
            empty.style.display = "";
            empty.querySelector("p").textContent = "该玩家暂无游戏记录";
            return;
        }
        empty.style.display = "none";
        var html = '<div class="winrate-player-name">' + escHtml(data.nickname) + " 的角色胜率</div>";
        data.roles.forEach(function (r) {
            var barClass = r.win_rate >= 60 ? "high" : r.win_rate >= 40 ? "mid" : "";
            html +=
                '<div class="winrate-role-row">' +
                '<div class="winrate-role-label">' +
                '<span class="role-tag role-' +
                r.role +
                '">' +
                (ROLE_MAP[r.role] || r.role) +
                "</span>" +
                "</div>" +
                '<div class="winrate-bar-wrap">' +
                '<div class="winrate-bar ' +
                barClass +
                '" style="width:' +
                Math.max(r.win_rate, 2) +
                '%"></div>' +
                "</div>" +
                '<div class="winrate-stats">' +
                '<div class="winrate-pct">' +
                r.win_rate +
                "%</div>" +
                '<div class="winrate-detail">' +
                r.wins +
                "胜 / " +
                r.losses +
                "负 (共" +
                r.total +
                "局)" +
                "</div>" +
                "</div>" +
                "</div>";
        });
        content.innerHTML = html;
    }

    function initActivityMonth() {
        var sel = $("#activityMonth");
        var now = new Date();
        sel.innerHTML = "";
        for (var i = 0; i < 12; i++) {
            var d = new Date(now.getFullYear(), now.getMonth() - i, 1);
            var val = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
            var label = d.getFullYear() + "年" + (d.getMonth() + 1) + "月";
            var opt = document.createElement("option");
            opt.value = val;
            opt.textContent = label;
            sel.appendChild(opt);
        }
    }

    function loadActivity() {
        var sel = $("#activityMonth");
        var parts = sel.value.split("-");
        var year = parts[0];
        var month = parts[1];
        api("GET", "/api/stats/activity?year=" + year + "&month=" + month)
            .then(function (data) {
                renderActivity(data);
            })
            .catch(function (e) {
                toast(e.message, "error");
            });
    }

    function renderActivity(data) {
        var content = $("#activityContent");
        var empty = $("#emptyActivity");
        if (!data || !data.length) {
            content.innerHTML = "";
            empty.style.display = "";
            return;
        }
        empty.style.display = "none";
        var maxCount = data[0].game_count;
        var podiumHtml = "";
        var restHtml = "";

        if (data.length >= 3) {
            var ordered = [data[1], data[0], data[2]];
            podiumHtml = '<div class="activity-podium">';
            ordered.forEach(function (item, i) {
                var rank = i === 0 ? 2 : i === 1 ? 1 : 3;
                podiumHtml +=
                    '<div class="podium-item">' +
                    '<div class="podium-avatar">' +
                    AVATARS[item.player_id % AVATARS.length] +
                    "</div>" +
                    '<div class="podium-name">' +
                    escHtml(item.nickname) +
                    "</div>" +
                    '<div class="podium-count">' +
                    item.game_count +
                    "局</div>" +
                    '<div class="podium-bar"></div>' +
                    "</div>";
            });
            podiumHtml += "</div>";
        }

        data.forEach(function (item, i) {
            var barWidth = Math.round((item.game_count / maxCount) * 100);
            restHtml +=
                '<div class="activity-row">' +
                '<div class="activity-rank ' +
                (i < 3 ? "top" : "") +
                '">' +
                (i + 1) +
                "</div>" +
                '<div class="activity-name">' +
                escHtml(item.nickname) +
                "</div>" +
                '<div class="activity-bar-wrap">' +
                '<div class="activity-bar" style="width:' +
                barWidth +
                '%"></div>' +
                "</div>" +
                '<div class="activity-count">' +
                item.game_count +
                "局</div>" +
                "</div>";
        });

        content.innerHTML = podiumHtml + restHtml;
    }

    function openModal(title, bodyHtml) {
        $("#modalTitle").textContent = title;
        $("#modalBody").innerHTML = bodyHtml;
        $("#modalOverlay").classList.remove("hidden");
    }

    function closeModal() {
        $("#modalOverlay").classList.add("hidden");
        $("#modalBody").innerHTML = "";
    }

    document.addEventListener("click", function (e) {
        var target = e.target;

        var navItem = target.closest(".nav-item");
        if (navItem) {
            showPage(navItem.dataset.page);
            $("#sidebar").classList.remove("open");
            return;
        }

        if (target.id === "btnAddPlayer") {
            showAddPlayerModal();
            return;
        }

        if (target.classList.contains("player-delete") || target.closest(".player-delete")) {
            var btn = target.classList.contains("player-delete") ? target : target.closest(".player-delete");
            deletePlayer(parseInt(btn.dataset.id, 10));
            return;
        }

        if (target.id === "btnAddGame") {
            showAddGameModal();
            return;
        }

        var gameHeader = target.closest(".game-header");
        if (gameHeader && !target.classList.contains("game-delete-btn") && !target.closest(".game-delete-btn")) {
            toggleGameDetail(parseInt(gameHeader.dataset.id, 10));
            return;
        }

        if (target.classList.contains("game-delete-btn") || target.closest(".game-delete-btn")) {
            var delBtn = target.classList.contains("game-delete-btn") ? target : target.closest(".game-delete-btn");
            deleteGame(parseInt(delBtn.dataset.delGame, 10));
            return;
        }

        if (target.id === "modalOverlay") {
            closeModal();
            return;
        }
        if (target.id === "modalClose") {
            closeModal();
            return;
        }
        if (target.id === "btnCancelModal") {
            closeModal();
            return;
        }
        if (target.id === "btnSubmitPlayer") {
            submitPlayer();
            return;
        }
        if (target.id === "btnSubmitGame") {
            submitGame();
            return;
        }
        if (target.id === "btnAddPlayerEntry" || target.closest("#btnAddPlayerEntry")) {
            addPlayerEntry();
            return;
        }
        if (target.classList.contains("player-entry-remove") || target.closest(".player-entry-remove")) {
            var removeBtn = target.classList.contains("player-entry-remove") ? target : target.closest(".player-entry-remove");
            removeBtn.closest(".player-entry").remove();
            return;
        }

        if (target.id === "hamburger") {
            $("#sidebar").classList.toggle("open");
            return;
        }
    });

    document.addEventListener("change", function (e) {
        if (e.target.id === "winratePlayer") {
            onWinratePlayerChange();
        }
        if (e.target.id === "activityMonth") {
            loadActivity();
        }
    });

    document.addEventListener("keydown", function (e) {
        if (e.key === "Escape") {
            closeModal();
        }
    });

    showPage("players");
})();
