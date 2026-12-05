# BBC-Loader

Web-App zum Einreihen von BBC-iPlayer-Sendungen und -Filmen. Ein Hintergrund-Job lädt sie mit
[yt-dlp](https://github.com/yt-dlp/yt-dlp) herunter, wandelt die Untertitel (TTML → ASS) um und
verschiebt alles auf ein Samba-Share (NAS), sortiert nach `TV/<Sendung>/` bzw. `Movies/<Film>/`.

Frontend (React/Vite) und Backend (Node/Express, SQLite) laufen zusammen in **einem** Docker-Container.
Das Image baut GitHub Actions bei jedem Push und legt es als `ghcr.io/kuehnert/bbcloader` ab
(`latest` = Branch `master`, sonst Tag = Branchname). Lokal bauen: `docker build -t ghcr.io/kuehnert/bbcloader:latest .`

## Deployment auf dem Nipogi

Voraussetzungen auf dem Nipogi: Docker mit Compose-Plugin und `cifs-utils`
(`sudo apt install cifs-utils`). Der Nipogi muss das NAS erreichen können.

### VPN

iPlayer funktioniert nur mit britischer IP. Deshalb läuft neben dem BBC-Loader ein eigener
VPN-Container ([gluetun](https://github.com/qdm12/gluetun-wiki)). Der BBC-Loader hängt in dessen
Netzwerk (`network_mode: service:vpn`): sein gesamter Internetverkehr geht durch das VPN, der Rest
des Nipogi nicht. Fällt das VPN aus, blockiert gluetun jeden Verkehr (Kill-Switch).
Das NAS wird vom Docker-Host eingebunden und läuft deshalb nicht über das VPN.

Voreingestellt ist **Proton VPN mit WireGuard** (UK-Server brauchen einen bezahlten Tarif, z. B. Plus):

1. Auf <https://account.protonvpn.com> anmelden → **Downloads** → **WireGuard configuration**.
2. Einen Namen vergeben (z. B. `bbcloader`), Plattform **GNU/Linux** bzw. **Router**,
   NAT-PMP aus lassen, ein beliebiges UK-Land/Server wählen → **Create**.
3. Aus der angezeigten Konfiguration nur den Wert hinter `PrivateKey = ` kopieren und in der
   `.env` als `WIREGUARD_PRIVATE_KEY=` eintragen. Der Schlüssel gilt für alle Proton-Server,
   gluetun wählt selbst einen britischen Streaming-Server (`VPN_STREAM_ONLY=on`).

Andere Anbieter: `VPN_SERVICE_PROVIDER`, `VPN_TYPE` und Zugangsdaten laut gluetun-Wiki
(„Providers“) eintragen.

Mit `REQUIRE_COUNTRY=GB` (mehrere Länder mit Komma, z. B. `GB,IE`) startet der BBC-Loader Downloads nur, wenn die öffentliche IP wirklich in
Großbritannien liegt. Die Status-Kachel „VPN / Public IP“ zeigt Land und IP an.

Prüfen von Hand:

```bash
docker compose logs vpn | tail -20
docker exec bbcloader curl -s https://ipinfo.io/json
```

Hinweis: Wird der VPN-Container neu erstellt (z. B. nach einem Update), muss der BBC-Loader mit
neu gestartet werden: `docker compose up -d --force-recreate`.

```bash
git clone https://github.com/kuehnert/bbcloader.git
cd bbcloader
cp .env.example .env
nano .env          # Admin-Zugang, VPN-Anbieter + Zugangsdaten, NAS_HOST, NAS_SHARE, NAS_USER, NAS_PASSWORD
docker compose up -d
```

Danach ist die App unter `http://<nipogi>:5000` erreichbar. Beim ersten Start wird der Admin aus
`ADMIN_EMAIL` / `ADMIN_PASSWORD` angelegt (Passwort mindestens 12 Zeichen).

Update:

```bash
git pull && docker compose pull && docker compose up -d
```

### Automatische Updates

Das Image wird bei jedem Push neu gebaut. Wer den BBC-Loader mit [Dockhand](https://dockhand.pro) betreibt,
schaltet dort beim Container `bbcloader` die automatischen Image-Updates mit einem Zeitplan ein (Cron, z. B.
`17 3 * * *` für nachts; stündlich wäre `0 * * * *`). Nur den bbcloader, nicht den VPN-Container. Ein Update
startet den Container neu; ein laufender Download wird danach fortgesetzt.
*Downloads → Technische Details → Updates* zeigt, welche Version läuft, ob es auf GitHub einen neueren Stand gibt,
ob das Image dazu schon gebaut ist und wann zuletzt geprüft wurde (alle 15 Minuten, oder per Knopf).
Ohne Dockhand: `docker compose pull && docker compose up -d`.

## Deployment mit Dockhand

`compose.yaml` funktioniert direkt als Git-Stack in [Dockhand](https://dockhand.pro). Alle Werte
kommen aus den Stack-Variablen von Dockhand, eine `.env`-Datei ist nicht nötig.

Einmalig auf dem Nipogi: `sudo apt install cifs-utils` und die Ordner für die Daten anlegen:

```bash
sudo mkdir -p /opt/bbcloader/data /opt/bbcloader/downloads /opt/bbcloader/gluetun
```

In Dockhand: **Stacks → Neu aus Git**

| Feld          | Wert                                          |
|---------------|-----------------------------------------------|
| Repository    | `https://github.com/kuehnert/bbcloader.git`   |
| Branch        | `master` (bzw. der Branch mit diesem Stand)   |
| Compose-Datei | `compose.yaml`                                |
| Stack-Name    | `bbcloader`                                   |

Stack-Variablen (die mit 🔒 in Dockhand als **Secret** markieren):

```dotenv
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=...                 # 🔒 mindestens 12 Zeichen
WIREGUARD_PRIVATE_KEY=...          # 🔒 Proton VPN, siehe Abschnitt VPN
NAS_HOST=192.168.1.10
NAS_SHARE=Videos
NAS_USER=bbcloader
NAS_PASSWORD=...                   # 🔒 ohne Komma
```

Alles andere hat sinnvolle Standardwerte (Proton VPN, WireGuard, UK, Port 5000, `REQUIRE_COUNTRY=GB`).
Überschreiben lässt sich jede Variable aus `.env.example`, z. B. `HTTP_PORT` oder `VPN_SERVER_CITIES`.

Datenbank und VPN-Daten liegen standardmäßig in den Docker-Volumes `bbcloader_data` und
`bbcloader_gluetun`. Die überleben ein Neu-Deployen und ein Neu-Klonen des Repos. Wer lieber einen
Host-Ordner möchte, setzt `DATA_PATH` usw. auf einen **absoluten** Pfad. Relative Pfade wie `./data`
landen bei Docker Desktop/Dockhand auf der nur etwa 8 GB großen Systemplatte der Docker-VM.

### Speicherorte

| Im Container | Auf dem Host        | Inhalt                                                  |
|--------------|---------------------|---------------------------------------------------------|
| `/data`      | Volume `bbcloader_data` | SQLite-Datenbank `bbcloader.db`, generiertes JWT-Secret |
| `/media`     | Samba-Share des NAS | fertige Dateien (`DESTINATION_TV`, `DESTINATION_MOVIES`) und laufende Downloads in `/media/temp` |
| `/downloads` | Volume `bbcloader_downloads` | nur genutzt, wenn `DOWNLOAD_DIR=/downloads` gesetzt ist  |

Laufende Downloads landen standardmäßig in `/media/temp` auf dem NAS (`DOWNLOAD_DIR`). So füllt sich
die lokale Platte nie, und das Verschieben am Ende ist nur ein Umbenennen. Reste abgebrochener
Downloads räumt der BBC-Loader selbst weg. Dabei löscht er nur seine eigenen Dateien
(yt-dlp-Zwischendateien und Dateien, die wie ein Eintrag der Warteschlange heißen).
Sind weniger als `MIN_FREE_GB` (Standard 3) frei, pausieren die Downloads, und die Oberfläche sagt warum.

Das Share wird von Docker selbst per CIFS eingebunden (Volume `nas` in `compose.yaml`).
Docker legt das Volume nur einmal an. Wenn du die NAS-Zugangsdaten später änderst:

```bash
docker compose down && docker volume rm bbcloader_nas && docker compose up -d
```

Ist das Share schon auf dem Host eingebunden (z. B. per `/etc/fstab` unter `/mnt/video`), einfach
`MEDIA_PATH=/mnt/video` setzen. Dann wird dieser Ordner verwendet und `NAS_*` ignoriert.

#### Fehler „failed to mount local volume … resource temporarily unavailable“

Docker konnte das Share nicht einbinden. Den genauen Grund zeigt ein Testmount auf dem Host:

```bash
sudo mkdir -p /mnt/test
sudo mount -t cifs //192.168.168.2/Video /mnt/test -o username=plex,vers=3.0
sudo dmesg | tail -20
```

Häufige Ursachen: Das NAS spricht kein SMB 3.0 (dann `vers=2.1`, `2.0` oder `1.0` probieren und
den funktionierenden Wert als `NAS_SMB_VERSION` eintragen), falscher Freigabename, falsche
Zugangsdaten oder `cifs-utils` fehlt. Nach jeder Änderung das alte Volume löschen, sonst nutzt
Docker die alten Optionen weiter: `docker volume rm bbcloader_nas`.

### Plex: keine doppelten Downloads

Mit `PLEX_URL` und `PLEX_TOKEN` gleicht der BBC-Loader mit deiner Plex-Bibliothek ab:

* Filme und Episoden, die Plex schon hat, werden beim Hinzufügen abgelehnt („bereits in Plex“).
  Filme werden über Titel und Jahr (±1) erkannt, Episoden über Serie, Staffel und Episodennummer.
* Kurz vor jedem Download wird nochmal geprüft; Treffer bleiben in der Warteschlange mit
  „In Plex ✔ übersprungen“ und werden nicht geladen.
* Der Reiter „Programm“ (Serien und Filme getrennt wählbar) zeigt je Sendung, wie viele Episoden es im iPlayer gibt und wie viele davon in
  Plex liegen (Abgleich über Staffel und Episodennummer; passt nur der Titel, steht dort „vermutlich in
  Plex“). Die Liste lässt sich nach Genre, Anfangsbuchstabe, Suchbegriff und Plex-Stand filtern.
  Ein Klick auf eine Sendung zeigt alle Episoden einer Sendung; vorgewählt sind die, die weder in Plex noch
  in der Warteschlange sind. Episoden ohne erkennbare Nummer landen ungetaggt in der Warteschlange und
  müssen dort erst geprüft werden. Die Episodenlisten holt der BBC-Loader einmal täglich im Hintergrund.
* Unabhängig von Plex wird nie eine Datei überschrieben: existiert der Name schon, heißt die neue
  Datei `… (BBC).mkv`.
* Videos werden als MKV gespeichert (`VIDEO_FORMAT=mkv`): die BBC-Streams haben Eigenheiten bei
  Zeitstempeln und AAC, an denen MP4 scheitert bzw. einen zusätzlichen Reparaturdurchlauf braucht.
  Weitere yt-dlp-Optionen lassen sich über `YTDLP_ARGS` mitgeben.

Plex-Token finden: in Plex Web bei einem beliebigen Film „⋯ → Medieninfo → XML anzeigen“, in der
Adresse steht `X-Plex-Token=…`. Da der BBC-Loader hinter dem VPN hängt, muss das Heimnetz in
`LAN_SUBNETS` stehen (z. B. `192.168.168.0/24`), sonst erreicht er Plex nicht.

Klappt die Verbindung nicht, zeigt *Downloads → Technische Details → Plex* den genauen Grund,
die aufgerufene Adresse und einen Tipp; dort lässt sich die Verbindung auch neu aufbauen.

| Fehler | Bedeutung |
| --- | --- |
| Plex antwortet nicht rechtzeitig / Zeitüberschreitung | Pakete kommen nicht an. Fast immer: `LAN_SUBNETS` fehlt oder steht nicht als `FIREWALL_OUTBOUND_SUBNETS` im `vpn`-Dienst. Läuft Plex auf demselben Windows-PC wie Docker: in der Windows-Firewall eingehend TCP 32400 erlauben (für das Profil „Privat“ und das Docker/WSL-Netz). |
| Verbindung abgelehnt | Der Rechner antwortet, aber Plex nicht: falscher Port oder Plex läuft nicht. |
| Token ungültig (HTTP 401) | `PLEX_TOKEN` neu auslesen. |

### Filme im Programm

Neben den Serien (Gruppe `AVAILABLE_GROUPS`, Standard: Box Sets) holt der BBC-Loader die Filme aus der
Kategorie `AVAILABLE_CATEGORIES` (Standard `films`) und markiert sie als Filme. Welcher Endpunkt der BBC
dafür der richtige ist, ließ sich nicht prüfen; *Downloads → Technische Details → Programmliste von der BBC*
zeigt, ob es geklappt hat und sonst den Fehler. Dann hilft `node backend/bin/collect-samples.js --films`:
das probiert die Endpunkte durch und legt die Antworten ab. Filme werden mit Titel und Jahr aus den BBC-Daten
angelegt und brauchen keine Prüfung von Hand.

### Specials ohne Staffel

Die BBC nummeriert Specials („Christmas Special 2023“) nicht, Plex (TheTVDB) schon, meist als Staffel 0 („Specials“).
Der BBC-Loader sucht die Nummer in dieser Reihenfolge: 1. Hat Plex von der Sendung schon eine Episode mit dem
gleichen Sendedatum (einen Tag Abweichung erlaubt), ist das sie, und sie zählt als „in Plex“. 2. Sonst fragt er mit
`TVDB_API_KEY` (v4, optional) TheTVDB nach der Episode mit dem Datum, bei mehreren nach dem Namen. Gefundene
Episoden erscheinen als `S00E05` mit dem Hinweis „Nummer von TheTVDB“ und werden wie normale Episoden freigegeben.
Was sich nicht eindeutig zuordnen lässt, bleibt ohne Nummer und muss in den Downloads geprüft werden.
Den Key vergibt TheTVDB pro Projekt nach Prüfung (kostenlos mit Nennung) oder als Abo-PIN für etwa 12 € im Jahr
(`TVDB_PIN`); ohne Key funktioniert nur Schritt 1. Gefragt wird nur, wenn du die Episodenliste einer Sendung
mit solchen Episoden öffnest oder lädst; *Downloads → Technische Details → TheTVDB* zeigt, ob der Key geht.

### IMDb-Score und Besetzung

Mit `OMDB_API_KEY` (kostenlos auf <https://www.omdbapi.com/apikey.aspx>, 1000 Abfragen pro Tag) zeigt das
Programm IMDb-Score und die wichtigsten Schauspieler und lässt sich nach Score filtern und sortieren. Die
Werte stammen von OMDb und werden gespeichert (90 Tage, „nicht gefunden“ 7 Tage). Abgefragt wird, was die
Seite gerade anzeigt, außerdem im Hintergrund langsam der Rest, damit auch unbekannte gute Sendungen
auffallen. Das Budget: höchstens `OMDB_DAILY_LIMIT` Abfragen am Tag insgesamt (Standard 900), der
Hintergrund davon bis `OMDB_BACKGROUND_LIMIT` (Standard 600, `0` schaltet ihn aus). Die Zuordnung läuft
über den Titel und kann bei gleichnamigen Sendungen danebenliegen; in der Detailansicht hilft der Link
zur IMDb-Seite beim Prüfen.

Unter *Downloads → Technische Details → OMDb* steht, ob der Key im Container ankommt (nur die ersten
zwei Zeichen und die Länge), ob die letzte Anfrage funktioniert hat, und „Key testen“ prüft ihn sofort.
Kommt er nicht an, fehlt die Variable in der Stack-Konfiguration oder die `compose.yaml` ist veraltet.

### Hinweise

* yt-dlp wird bei jedem Containerstart aktualisiert (`YTDLP_AUTO_UPDATE`). Wenn Downloads plötzlich
  fehlschlagen, hilft meist schon `docker compose restart`.
* Logs: `docker compose logs -f`
* Backup: `docker run --rm -v bbcloader_data:/data -v "$PWD":/backup alpine cp /data/bbcloader.db /backup/`
* Filme werden mit „Tagged = nein“ angelegt und müssen vor dem Download in der Oberfläche
  geprüft/bearbeitet werden. Serienfolgen werden automatisch getaggt.

## Beispieldaten sammeln

`backend/bin/collect-samples.js` holt für Sendungen die Rohdaten von der BBC (iBL-API, iPlayer-Seiten),
optional auch von Plex und OMDb, und legt sie in Dateien ab. Damit lässt sich prüfen, ob Folgenlisten
und Nummern richtig gelesen werden. Es braucht nur Node 18+, am besten mit britischer IP (VPN):

```bash
node backend/bin/collect-samples.js                      # fragt nach ID, iPlayer-Link oder Suchbegriff
node backend/bin/collect-samples.js --search "thatcher"  # erst suchen, dann auswählen
node backend/bin/collect-samples.js p0abcdef --groups    # ID direkt, dazu die Box-Set-Liste
PLEX_URL=http://… PLEX_TOKEN=… OMDB_API_KEY=… node backend/bin/collect-samples.js
```

Ergebnis: `bbc-samples/<id>-<name>/` mit einer `_index.json` (welche Anfrage, welcher Status). Schlüssel
werden nicht gespeichert. Sinnvoll sind 3–5 verschiedene Sendungen: mehrere Staffeln, eine mit Specials
oder ohne Nummern, ein Film. Mit `tar czf bbc-samples.tgz bbc-samples` packen.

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
