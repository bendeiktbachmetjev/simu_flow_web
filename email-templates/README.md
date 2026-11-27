# E-mail templates

## confirm-signup.html

The message body of Supabase's "Confirm signup" mail (sent when a student signs up in the app).
Bilingual: Lithuanian first, English second.

- **Where to paste:** Supabase dashboard → Authentication → Emails → Templates → "Confirm signup" → Message body (paste the whole file).
- **Subject** (separate field): `Patvirtinkite el. paštą – SimuFlow | Confirm your e-mail`
- **Supabase variables used:**
  - `{{ .SiteURL }}` – filled with the project's Site URL (`https://www.simuflow.net`).
  - `{{ .TokenHash }}` – the confirmation token. Both buttons link to
    `{{ .SiteURL }}/confirm-email?token_hash={{ .TokenHash }}&type=email`.
- **Before switching the template on**, these must already be live on www.simuflow.net:
  - the page `/confirm-email` (it confirms the address only when the person presses its button, so mail scanners that open links cannot use the link up);
  - the image `/email/icon.png` (192×192, white background). The mail and the page
    ask for it as `/email/icon.png?v=1`: Cloudflare keeps copies of `.png` addresses
    for hours (it even kept the site's fallback page that was served there before the
    file existed). Raise the number whenever the picture changes.
- **Brevo rewrites every link** in the mail for click counting (this cannot be switched off). So never show a raw URL or a domain name as visible link text – a visible address that differs from the real target looks like phishing to mail filters. All links use plain words.
- **Supabase strips HTML comments** (it renders the body with Go `html/template`), so Outlook conditional comments (`<!--[if mso]>`, VML buttons) cannot be used – they never reach the recipient.
- **Buttons are table cells** with `bgcolor` and `mso-padding-alt`, so they stay real buttons in desktop Outlook without any conditional comment.
- **The file is pure ASCII on purpose.** Every Lithuanian letter and every dash is written as a numeric character reference (`š` is `&#353;`, `ą` is `&#261;`, `–` is `&#8211;` …). On 2026-11-27 the file was copied to the clipboard with `pbcopy` from a shell that had no UTF-8 locale; `pbcopy` then read the UTF-8 bytes as Mac Roman and the mail went out with `pa≈°to` instead of `pašto`. Keep new text ASCII the same way, and when copying from a terminal use `LC_ALL=en_US.UTF-8 pbcopy < email-templates/confirm-signup.html`. The **subject** is not HTML: it must be pasted as real letters.

## Local preview

From the repository root, with the dev server running (`npx vite --port 5193 --strictPort`):

```sh
# strip comments the way Supabase does, then fill the two variables
perl -0pe 's/<!--.*?-->//gs; s/\{\{ \.SiteURL \}\}/http:\/\/localhost:5193/g; s/\{\{ \.TokenHash \}\}/preview-token-0000000000/g' \
    email-templates/confirm-signup.html > public/mail-preview.html
# open http://localhost:5193/mail-preview.html at 375 px and ~1200 px width
rm public/mail-preview.html   # do not commit the preview copy
```
