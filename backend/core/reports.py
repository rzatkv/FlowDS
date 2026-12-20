"""Excel / text / PDF reports.

PDFs are built with fpdf2 + HarfBuzz text shaping: Persian text is
stored in logical order with a proper ToUnicode map, so the visual
RTL rendering is correct AND text extraction (pdftotext, copy/paste,
screen readers) returns the sentences in reading order with Latin
tokens (pending, charts.read, ...) in their logical place. The old
reportlab + arabic-reshaper path stored visual-order presentation
forms, which extracted reversed/scrambled.
"""
import io
from pathlib import Path

from django.conf import settings

ASSETS = Path(settings.BASE_DIR) / "assets"

NAVY = (31, 58, 95)
LIGHT = (238, 243, 248)
GRID = (185, 196, 208)
CODE_BG = (238, 243, 248)
CODE_FG = (16, 35, 59)


def _font_files():
    regular = ASSETS / "Vazirmatn-Regular.ttf"
    bold = ASSETS / "Vazirmatn-Bold.ttf"
    if not regular.exists() or not bold.exists():
        # Repo is text-only: fonts ship base64 and decode on first use.
        import base64
        from assets.fonts_b64 import VAZIRMATN_BOLD_B64, VAZIRMATN_REGULAR_B64
        ASSETS.mkdir(parents=True, exist_ok=True)
        regular.write_bytes(base64.b64decode(VAZIRMATN_REGULAR_B64))
        bold.write_bytes(base64.b64decode(VAZIRMATN_BOLD_B64))
    return regular, bold


def _new_pdf(orientation="P", title="FlowDS"):
    from fpdf import FPDF

    regular, bold = _font_files()
    pdf = FPDF(orientation=orientation, unit="mm", format="A4")
    pdf.set_title(title)
    pdf.set_author("FlowDS")
    pdf.set_margins(16, 16, 16)
    pdf.set_auto_page_break(True, margin=16)
    pdf.add_font("Vazirmatn", "", str(regular))
    pdf.add_font("Vazirmatn", "B", str(bold))
    pdf.set_text_shaping(True)
    pdf.add_page()
    return pdf


def make_xlsx(title, headers, rows):
    from openpyxl import Workbook
    wb = Workbook()
    ws = wb.active
    ws.title = title[:31]
    ws.append(headers)
    for row in rows:
        ws.append(row)
    for col in ws.columns:
        ws.column_dimensions[col[0].column_letter].width = 22
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def make_txt(title, headers, rows):
    lines = [title, " | ".join(headers), "-" * 80]
    lines += [" | ".join(str(c) for c in row) for row in rows]
    return ("\n".join(lines) + "\n").encode("utf-8")


def _table(pdf, headers, rows, widths, fa, header_size=9.5, body_size=9.5):
    """Simple bordered table; fa columns render right-to-left (first
    logical column on the right), cell text stays logical order."""
    if fa:
        headers = list(reversed(headers))
        rows = [list(reversed(r)) for r in rows]
        widths = list(reversed(widths))
    align = "R" if fa else "L"

    def draw_row(cells, bold, fill):
        pdf.set_font("Vazirmatn", "B" if bold else "",
                     header_size if bold else body_size)
        # Measure wrapped height per cell first.
        heights = []
        for text, w in zip(cells, widths):
            lines = pdf.multi_cell(w - 2, 5, str(text), dry_run=True,
                                   output="LINES")
            heights.append(max(1, len(lines)) * 5)
        height = max(heights) + 2
        if pdf.get_y() + height > pdf.page_break_trigger:
            pdf.add_page()
        x0, y0 = pdf.get_x(), pdf.get_y()
        for text, w in zip(cells, widths):
            x = pdf.get_x()
            if fill:
                pdf.set_fill_color(*fill)
                pdf.rect(x, y0, w, height, style="F")
            pdf.set_draw_color(*GRID)
            pdf.rect(x, y0, w, height)
            pdf.set_xy(x + 1, y0 + 1)
            mono = fa and str(text).isascii() and text
            if mono:
                pdf.set_font("courier", "B" if bold else "", body_size)
                pdf.multi_cell(w - 2, 5, str(text), align="L")
                pdf.set_font("Vazirmatn", "B" if bold else "",
                             header_size if bold else body_size)
            else:
                pdf.multi_cell(w - 2, 5, str(text), align=align)
            pdf.set_xy(x + w, y0)
        pdf.set_xy(x0, y0 + height)

    pdf.set_text_color(255, 255, 255)
    draw_row(headers, bold=True, fill=NAVY)
    pdf.set_text_color(0, 0, 0)
    for i, row in enumerate(rows):
        draw_row(row, bold=False, fill=LIGHT if i % 2 else None)


def make_pdf(title, headers, rows, lang="fa"):
    fa = lang == "fa"
    pdf = _new_pdf(orientation="L", title=title)
    pdf.set_margins(12, 14, 12)
    pdf.set_x(12)
    pdf.set_font("Vazirmatn", "B", 16)
    pdf.multi_cell(0, 9, title, align="R" if fa else "L")
    pdf.ln(4)
    width = pdf.w - 24
    col = width / max(1, len(headers))
    _table(pdf, headers, rows, [col] * len(headers), fa)
    return bytes(pdf.output())


def make_api_docs_pdf(payload, lang="fa"):
    """Full web-service docs PDF: intro, Bearer auth, lifecycle,
    permissions, every endpoint with description, request/response
    samples, curl sample, errors. fa is RTL with Vazirmatn and logical
    text order; code/JSON blocks stay LTR monospace."""
    import json as _json

    fa = lang == "fa"
    title = "مستندات وب‌سرویس FlowDS" if fa else "FlowDS Web Service API Documentation"
    pdf = _new_pdf(title=title)
    align = "R" if fa else "L"
    width = pdf.w - 32
    L = (lambda fa_text, en_text: fa_text if fa else en_text)

    def para(text, size=10.5, bold=False, height=6.2, color=(0, 0, 0),
             space_before=0, space_after=0):
        if space_before:
            pdf.ln(space_before)
        pdf.set_font("Vazirmatn", "B" if bold else "", size)
        pdf.set_text_color(*color)
        pdf.set_x(16)
        pdf.multi_cell(width, height, str(text), align=align)
        pdf.set_text_color(0, 0, 0)
        if space_after:
            pdf.ln(space_after)

    def heading(text, size=14):
        para(text, size=size, bold=True, height=8, color=NAVY, space_before=4,
             space_after=1)

    def code_block(text):
        pdf.set_font("courier", "", 8.5)
        pdf.set_text_color(*CODE_FG)
        lines = []
        for ln in str(text).splitlines() or [""]:
            # Wrap long code lines by character width, keep LTR.
            while pdf.get_string_width(ln) > width - 6 and len(ln) > 1:
                cut = len(ln)
                while cut > 1 and pdf.get_string_width(ln[:cut]) > width - 6:
                    cut -= 1
                lines.append(ln[:cut])
                ln = ln[cut:]
            lines.append(ln)
        for i, ln in enumerate(lines):
            if pdf.get_y() + 5 > pdf.page_break_trigger:
                pdf.add_page()
            pdf.set_fill_color(*CODE_BG)
            pdf.set_draw_color(*GRID)
            pdf.set_x(16)
            pdf.cell(width, 5, "  " + ln, border="LR" +
                     ("T" if i == 0 else "") +
                     ("B" if i == len(lines) - 1 else ""),
                     fill=True, align="L", new_x="LMARGIN", new_y="NEXT")
        pdf.set_text_color(0, 0, 0)
        pdf.ln(1.5)

    para(title, size=19, bold=True, height=10, space_after=2)
    para(payload["intro"][lang], space_after=2)
    para(L("آدرس پایه:", "Base URL:") + " " + payload["base_url"])
    heading(L("احراز هویت", "Authentication"))
    para(payload["auth_text"][lang], space_after=2)
    code_block("Authorization: Bearer <token>")
    if payload.get("lifecycle"):
        heading(L("دوره و وضعیت سرویس", "Service period and status"))
        para(payload["lifecycle"][lang])
    heading(L("دسترسی‌ها", "Permissions"))
    para(L("هر کلید وب‌سرویس یک نقش دارد و فقط متدهایی را می‌تواند صدا بزند که دسترسی آن‌ها در نقشش باشد.",
           "Each web-service key has a role and may call only the methods whose permission is in that role."),
         space_after=2)
    _table(pdf, [L("دسترسی", "Permission"), L("توضیح", "Description")],
           [[code, fa_desc if fa else en_desc]
            for code, fa_desc, en_desc in payload["permissions"]],
           [width * 0.38, width * 0.62], fa)
    heading(L("متدها", "Methods"))
    for e in payload["endpoints"]:
        para(e["title_fa"] if fa else e["title_en"], size=11, bold=True,
             height=7, space_before=3, space_after=1)
        code_block(f"{e['method']} {e['path']}")
        para(L("دسترسی لازم: ", "Required permission: ") + e["permission"],
             space_after=1)
        para(e.get("desc_fa" if fa else "desc_en", ""))
        if e.get("request") is not None:
            para(L("نمونه درخواست", "Request sample"), size=11, bold=True,
                 height=7, space_before=2, space_after=1)
            code_block(_json.dumps(e["request"], ensure_ascii=False, indent=2))
        para(L("نمونه پاسخ", "Response sample"), size=11, bold=True,
             height=7, space_before=2, space_after=1)
        code_block(_json.dumps(e["response"], ensure_ascii=False, indent=2))
        para(L("نمونه کد (curl)", "Code sample (curl)"), size=11, bold=True,
             height=7, space_before=2, space_after=1)
        code_block(e["samples"]["curl"])
        pdf.set_draw_color(*GRID)
        pdf.line(16, pdf.get_y() + 1, 16 + width, pdf.get_y() + 1)
        pdf.ln(3)
    heading(L("خطاها", "Errors"))
    _table(pdf, [L("کد", "Code"), L("توضیح", "Description")],
           [[code, fa_desc if fa else en_desc]
            for code, fa_desc, en_desc in payload["errors"]],
           [width * 0.30, width * 0.70], fa)
    pdf.ln(3)
    para(payload["notes"][lang])
    return bytes(pdf.output())
