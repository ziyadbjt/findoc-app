# Déploiement

Une seule API : FastAPI (`backend/`). Le frontend (`frontend/`) reste sur Vercel.

## API sur Railway

1. Dans Railway, créez un service depuis le dépôt GitHub et mettez son **Root Directory** sur `backend`.
   Railway lit `backend/railway.toml` et construit `backend/Dockerfile`.
2. Ajoutez un **volume** monté sur `/data` : la base SQLite (`/data/findoc.db`) et les fichiers importés
   (`/data/uploads`) y sont conservés entre deux déploiements.
3. Variables d'environnement :
   - `SECRET_KEY` : obligatoire, générez-la avec `python -c "import secrets; print(secrets.token_urlsafe(48))"`
   - `ANTHROPIC_API_KEY` : pour la lecture des factures par Claude, le chat et le rapport mensuel
   - `FRONTEND_ORIGINS` : l'URL du frontend, par exemple `https://findoc.vercel.app` (plusieurs URL séparées par des virgules)
   - optionnel : `ANTHROPIC_MODEL` (défaut `claude-opus-5-5`), `TAUX_BAM` (défaut `2.25`), `MAX_UPLOAD_MB` (défaut `20`)
4. Premier compte : sur une base vide, définissez `ADMIN_EMAIL` et `ADMIN_PASSWORD` ; l'API crée ce compte admin
   au démarrage (seulement s'il n'existe encore aucun utilisateur). Les autres comptes se créent ensuite depuis
   la page Admin. Pour partir de la base de démo à la place, copiez `backend/findoc.db` dans le volume (`/data/findoc.db`).
5. Vérifiez : `GET https://votre-api.up.railway.app/health` renvoie `{"status": "ok"}`.

La lecture de factures par RAG (apprentissage des corrections) demande PyTorch et alourdit l'image de plusieurs Go.
Elle est désactivée par défaut ; pour l'activer, ajoutez la variable de build `WITH_RAG=true`.

## Frontend sur Vercel

1. Variable d'environnement : `VITE_API_URL=https://votre-api.up.railway.app`
2. Redéployez. Sans `VITE_API_URL`, le frontend affiche des données de démonstration.
3. Optionnel : `VITE_DEMO_LOGIN=true` affiche les identifiants de démo sur la page de connexion,
   `VITE_TAUX_BAM` aligne le taux BAM affiché sur celui de l'API.

## Docker Compose (auto-hébergement)

```bash
cp .env.example .env   # renseignez SECRET_KEY et ANTHROPIC_API_KEY
docker compose up --build
```

Frontend sur http://localhost, API sur http://localhost:8000.
