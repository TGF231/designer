# Designer

Editor visual da página inicial de megstation.com. Serve em `designer.megstation.com` (GitHub Pages deste repositório).
Não tem backend: salva o `layout.json` do repositório `TGF231/TGF231.github.io` pela API do GitHub, e o site republica sozinho.

## Acesso restrito
Só abre o editor quem colar um token do GitHub com escrita no repositório do site. Sem ele, nada é lido nem gravado.

Crie em GitHub → Settings → Developer settings → Fine-grained tokens:
- Repository access: **somente** `TGF231/TGF231.github.io`
- Permissions: **Contents: Read and write** (nada mais)

O token fica no `sessionStorage`, ou no `localStorage` se marcar "Lembrar neste aparelho". Use este domínio só para o designer: outros apps na mesma origem leriam o token.

## Publicar
1. Repositório público `TGF231/designer`, Pages em *Deploy from a branch* → `main` / raiz.
2. Em Settings → Pages: domínio `designer.megstation.com` (o `CNAME` já está no repo) e **Enforce HTTPS**.
3. Hostinger → DNS: registro `CNAME`, nome `designer`, destino `tgf231.github.io`.

## Teste local
O site e a API só podem ser trocados em `localhost`: `?site=http://localhost:4173&api=http://localhost:PORTA/mock`.
