# BBC-Loader

Web-App zum Einreihen von BBC-iPlayer-Sendungen und -Filmen. Ein Hintergrund-Job lädt sie mit
[yt-dlp](https://github.com/yt-dlp/yt-dlp) herunter, wandelt die Untertitel (TTML → ASS) um und
verschiebt alles auf ein Samba-Share (NAS), sortiert nach `TV/<Sendung>/` bzw. `Movies/<Film>/`.

Frontend (React/Vite) und Backend (Node/Express, SQLite) laufen zusammen in **einem** Docker-Container.

## Deployment auf dem Nipogi

Voraussetzungen auf dem Nipogi: Docker mit Compose-Plugin und `cifs-utils`
(`sudo apt install cifs-utils`). Der Nipogi muss das NAS erreichen können. Für iPlayer braucht
der Download-Traffic eine britische IP, d. h. er muss über das VPN laufen.

```bash
git clone https://github.com/kuehnert/bbcloader.git
cd bbcloader
cp .env.example .env
nano .env          # Admin-Zugang, NAS_HOST, NAS_SHARE, NAS_USER, NAS_PASSWORD
docker compose up -d --build
```

Danach ist die App unter `http://<nipogi>:5000` erreichbar. Beim ersten Start wird der Admin aus
`ADMIN_EMAIL` / `ADMIN_PASSWORD` angelegt (Passwort mindestens 12 Zeichen).

Update:

```bash
git pull && docker compose up -d --build
```

### Speicherorte

| Im Container | Auf dem Host        | Inhalt                                                  |
|--------------|---------------------|---------------------------------------------------------|
| `/data`      | `./data`            | SQLite-Datenbank `bbcloader.db`, generiertes JWT-Secret |
| `/downloads` | `./downloads`       | laufende Downloads (lokal, schnell)                     |
| `/media`     | Samba-Share des NAS | fertige Dateien, `TV/` und `Movies/`                    |

Das Share wird von Docker selbst per CIFS eingebunden (Volume `nas` in `docker-compose.yml`).
Docker legt das Volume nur einmal an. Wenn du die NAS-Zugangsdaten später änderst:

```bash
docker compose down && docker volume rm bbcloader_nas && docker compose up -d
```

Ist das Share schon auf dem Host eingebunden (z. B. per `/etc/fstab` unter `/mnt/nas`), kannst du
stattdessen in `docker-compose.yml` `- nas:/media` durch `- /mnt/nas/Videos:/media` ersetzen und
den `volumes:`-Block unten entfernen.

### Hinweise

* yt-dlp wird bei jedem Containerstart aktualisiert (`YTDLP_AUTO_UPDATE`). Wenn Downloads plötzlich
  fehlschlagen, hilft meist schon `docker compose restart`.
* Logs: `docker compose logs -f`
* Backup: das Verzeichnis `./data` sichern.
* Filme werden mit „Tagged = nein“ angelegt und müssen vor dem Download in der Oberfläche
  geprüft/bearbeitet werden. Serienfolgen werden automatisch getaggt.

## Entwicklung

```bash
cd backend && npm install
DOWNLOAD_DIR=/tmp/bbc/dl DESTINATION_TV=/tmp/bbc/TV DESTINATION_MOVIES=/tmp/bbc/Movies \
  ADMIN_EMAIL=admin@example.com ADMIN_PASSWORD=supersecret123 \
  YTDLP_BIN=$PWD/src/utils/youtube-dl-fake npm run dev
```

```bash
cd frontend && npm install && npm run dev   # http://localhost:3000, /api wird an :5000 weitergeleitet
```

`src/utils/youtube-dl-fake` ersetzt yt-dlp und schreibt nur eine kleine Textdatei.
