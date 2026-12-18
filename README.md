# FinLogix Austral SpA — Plataforma DevSecOps

Repositorio del proyecto integrador (ABPro).

- `frontend/`: LogixPortal (Nginx no-root, puerto 8080)
- `backend/`: LogixPay-API (Node.js no-root, puerto 3000)
- `infra/`: Plantilla AWS CloudFormation (`template.yaml`)
- `.github/workflows/`: Pipeline DevSecOps (Gitleaks, Checkov, Trivy y despliegue)
