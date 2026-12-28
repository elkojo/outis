# Outis

**Send the document. Keep the names.** Outis replaces names and numbers in a document with numbered tags such as `[PERSON_4829]`. You give the tagged document to any AI or website, then put the real values back with your key.

### Open it: https://outis.fit/

Everything happens in your browser. There is no server, no account, no counter, and the document never leaves your computer.

*Outis is Greek for "Nobody", the name Odysseus gave the Cyclops. Once he was safe, he revealed the real one.*

## How it works

1. Add a document: Word, PDF, scan, photo, Markdown or text. Check what is hidden, and save the document and the key.
2. Give only the anonymized document to the AI. Never the key.
3. Add the AI's answer and your key. The real names go back in, also into a Word file with its formatting.

The interface is in English, Czech, Slovak, German and Spanish. There are rules for Czech and Slovak names in all their forms, German names with an "s" at the end, Spanish names with two surnames, and for addresses, accounts and national numbers: Czechia, Slovakia, Germany, Austria, Switzerland, Spain, Mexico, Colombia, Argentina, Chile. Other languages are searched by the model alone.

You can also [check a PDF that somebody has already blacked out](https://outis.fit/check/). Outis shows the text that is still below the black boxes.

## What to expect

No tool finds everything, so read the document once yourself before you share it. While the key exists, the document is legally pseudonymized, not anonymous (GDPR Art. 4(5)).

Measured on ten invented texts in five languages that were never used for tuning:

| What | Result |
|---|---|
| People | 59 of 59 mentions |
| Addresses | 14 of 14 |
| Accounts, phones, e-mails | 24 of 24 |
| National, company, insurance and document numbers | 17 of 17 |
| Everything together | 145 of 146 |
| Scans: wrong characters | 0.1 to 1.1 % |

The texts are few and were written for these tests, so real documents will do worse. Known weak spots: ordinary words are sometimes hidden by mistake, the review lists some harmless places, and handwriting, stamps and faint print are often not read.

## Check that nothing is sent

- Save the tool for offline use on the start page, disconnect from the internet, and work with a document.
- Or watch the Network tab of your browser: only files of this site are loaded, nothing is uploaded.
- The page forbids the browser to contact any other address (Content-Security-Policy), and the tests fail on every stray request.

GitHub hosts the site and sees the IP addresses of visitors, like any host.

## Česky

Outis nahradí jména a čísla v dokumentu značkami, například `[PERSON_4829]`. Dokument pak můžete dát jakékoli AI a skutečné hodnoty vrátíte svým klíčem. Vše probíhá ve vašem prohlížeči, dokument ho nikdy neopustí. Žádný nástroj nenajde všechno, proto si dokument před odesláním jednou přečtěte. Klíč nikdy nikomu neposílejte.

## Slovensky

Outis nahradí mená a čísla v dokumente značkami, napríklad `[PERSON_4829]`. Dokument potom môžete dať akejkoľvek AI a skutočné hodnoty vrátite svojím kľúčom. Všetko prebieha vo vašom prehliadači, dokument ho nikdy neopustí. Žiadny nástroj nenájde všetko, preto si dokument pred odoslaním raz prečítajte. Kľúč nikdy nikomu neposielajte.

## Deutsch

Outis ersetzt Namen und Zahlen in einem Dokument durch Platzhalter wie `[PERSON_4829]`. Das Dokument können Sie dann jeder KI geben und die echten Werte mit Ihrem Schlüssel wieder einsetzen. Alles geschieht in Ihrem Browser, das Dokument verlässt ihn nie. Kein Werkzeug findet alles, lesen Sie das Dokument deshalb vor dem Senden einmal durch. Schicken Sie den Schlüssel nie jemandem.

## Español

Outis cambia los nombres y números de un documento por etiquetas como `[PERSON_4829]`. Después puede dar el documento a cualquier IA y volver a poner los valores reales con su clave. Todo ocurre en su navegador y el documento nunca sale de él. Ninguna herramienta lo encuentra todo, así que lea el documento una vez antes de enviarlo. No envíe nunca la clave a nadie.

## Run it yourself

Needs Node.js 22.12 or newer.

```
npm ci
npm run build
npm run serve
```

`npm test` checks the logic. `npm run test:browser` checks the built site in Chrome, `npm run test:browsers` also in Firefox and WebKit. The tests use `poppler-utils`, `mupdf-tools` and `imagemagick`. For another address, set `OUTIS_SITE` when building.

Please never put real documents or real names into issues.

## License

[AGPL-3.0](LICENSE). Built on [@doccloak/core](https://www.npmjs.com/package/@doccloak/core), the detection model of [newmean.ai](https://newmean.ai), [PDF.js](https://mozilla.github.io/pdf.js/), [Tesseract.js](https://github.com/naptha/tesseract.js) and others, listed in [THIRD_PARTY.md](THIRD_PARTY.md).
