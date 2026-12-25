# Test texts

Every person, company and number here is invented. Company numbers start with 99, phone numbers and bank accounts are
made up or come from public documentation samples.

Markup: `⟦CATEGORY:id|text⟧`. Mentions with the same id are the same person or thing and must share one tag. `?` after
the id means the mention is ambiguous: it must be hidden, but must not be merged with anybody.

- `tuning/` may be read and used while improving the rules.
- `heldout/` is only for measuring. The report prints its counts, never its misses. Do not tune on it.
