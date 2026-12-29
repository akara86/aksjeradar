# Aksjeradar – faste regler for arbeid i dette repoet

## Personvern (viktigst)

Repoet og nettsiden er **offentlige**. Eierens beholdning, innskudd og andre personlige tall skal
**aldri** inn her – verken i kode, tester, kommentarer, plassholdere, eksempler, commit-meldinger,
skjermbilder eller filer som lagres på grenen `kontroll`.

- Personlige tall bor bare på telefonen (localStorage `ar.portfolio.v1`).
- Trenger en test en portefølje, bruk oppdiktede, runde tall (som i `tools/smoke.py`).
  Kopier aldri tall fra en samtale inn i en fil.
- Hemmeligheter (f.eks. Telegram-token) ligger bare som GitHub-hemmeligheter.
- E-postadressen til eieren er privat. Bruk `akara86@users.noreply.github.com` der en kilde krever kontaktadresse.

## Slik kontrolleres en endring

1. Endrer du noe i `docs/`, øk versjonen i `docs/sw.js` (`aksjeradar-vNN`), ellers får telefonen gammel kode.
2. Push til `main`. Arbeidsflyten «Aksjeradar daglig» bygger og publiserer (ca. 3 min).
3. Start `kontroll.yml` (workflow_dispatch). Den åpner den publiserte appen med en oppdiktet portefølje,
   regner verdigrafen etter og lagrer resultatet på grenen `kontroll` (`smoke.json` og skjermbilder).
4. Les `smoke.json`. `errors` skal være tom før endringen regnes som ferdig.

`docs/funds.json` lages i GitHub Actions og skal ikke committes. `docs/data.json` og `docs/stocks/` er
demofiler: kjør `git checkout -- docs/data.json docs/stocks` etter en lokal demokjøring.

## Tekst i appen

Norsk bokmål. Appen gir mekaniske vurderinger – ikke investeringsråd.
