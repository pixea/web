import support from "../content/contact.json" with { type: "json" };

export function contacts(locale) {
  const tel = support.phone.replaceAll(" ", "");
  const phone =
    locale === "sk"
      ? tel.replace(/^\+421(\d{3})(\d{3})(\d{3})$/, "0$1 $2 $3")
      : support.phone;
  return [
    [support.email, "mailto:" + support.email],
    [phone, "tel:" + tel],
  ];
}

export const link =
  'style="color:#173ba8;text-decoration:underline;white-space:nowrap"';
export const button =
  'style="display:inline-block;padding:14px 22px;background:#1c47c7;color:white;border:none;border-radius:12px;font:600 16px Arial,sans-serif;text-decoration:none;cursor:pointer"';

export function render(locale, title, content) {
  return `<!doctype html>
<html lang="${locale}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <title>${title}</title>
  <style>
    @media(prefers-color-scheme:dark) {
      body {background:#141518!important;color:#f0f0f3!important}
      a:not(.primary),.brand {color:#9dbaff!important}
      .muted {color:#bfc3cf!important}
      .summary {background:#202532!important}
      footer {border-color:#36373b!important}
    }
  </style>
</head>
<body style="margin:0;background:#fff;color:#191a20;font:16px/25px Arial,sans-serif">
  <main style="max-width:536px;padding:36px 22px;margin:0 auto">
    <div class="brand" style="font-size:24px;font-weight:700;letter-spacing:-1px;color:#2859df;margin-bottom:28px">Pixea</div>
    <h1 style="font-size:26px;line-height:32px;letter-spacing:-.5px;margin:0 0 16px;overflow-wrap:anywhere">${title}</h1>
    ${content}
  </main>
</body>
</html>`;
}
