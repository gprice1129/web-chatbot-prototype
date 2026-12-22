# Parser test fixtures

Small files `test/unit/parser.test.ts` reads. Each is made by hand or by a
tool, not taken from a real upload.

| File | What it holds | How it was made |
|---|---|---|
| `plain.docx` | Two paragraphs: `Hello parser`, `Second paragraph`. | Three XML parts zipped by a script. |
| `blank.docx` | Two empty paragraphs. | The same way. |
| `with_warnings.docx` | A paragraph, an unknown `w:mystery` element three times, and a line break of the unknown type `sparkle`. | The same way. |
| `plain.pdf` | Two pages: `Hello parser`, `Second page`. | Ghostscript 10.07 from PostScript, with `-dCompatibilityLevel=1.4`. |
| `no_text.pdf` | One page with a drawn line and no text. | The same way. |

`pdf-parse` can refuse the first PDF a process gives it, though the file is
sound. `parser.test.ts` gives it one before its tests for that reason.
