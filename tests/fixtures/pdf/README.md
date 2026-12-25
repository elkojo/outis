# PDF samples

All people and numbers are invented. The files come from real programs, because each writes PDF in its own way.

| File | Made with |
|---|---|
| `contract-chrome.pdf`, `letter-chrome.pdf` | `google-chrome --headless=new --no-pdf-header-footer --print-to-pdf=X.pdf X.html` |
| `contract-libreoffice.pdf` | LibreOffice 24.2: `soffice --headless --writer --convert-to odt X.html`, then `--convert-to pdf:writer_pdf_Export X.odt` |

The letter has narrow justified columns, an account number broken after its hyphen and a name with an invisible hyphen.
