"""Generate public/sample.pdf: a short, entirely fictional tenancy agreement used by "Try the sample".

Run: python3 scripts/make-sample.py  (needs reportlab)
"""
from pathlib import Path
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, PageBreak

OUT = Path(__file__).resolve().parent.parent / "public" / "sample.pdf"

styles = getSampleStyleSheet()
body = ParagraphStyle("body", parent=styles["BodyText"], fontName="Helvetica", fontSize=10.5, leading=15, spaceAfter=7)
h1 = ParagraphStyle("h1", parent=styles["Title"], fontName="Helvetica-Bold", fontSize=20, spaceAfter=4, alignment=0)
h2 = ParagraphStyle("h2", parent=styles["Heading2"], fontName="Helvetica-Bold", fontSize=13, spaceBefore=10, spaceAfter=5)
note = ParagraphStyle("note", parent=body, fontName="Helvetica-Oblique", textColor="#555555")

SECTIONS = [
    ("1. Parties", [
        "This agreement is made between Harbourline Lettings Ltd (the Landlord) and Priya Natarajan (the Tenant). "
        "Both parties are fictional and any resemblance to real people or companies is coincidental.",
        "The property is Flat 4B, 27 Lantern Row, Millbrook, a fictional one-bedroom flat let unfurnished except for "
        "the kitchen appliances listed in the inventory.",
    ]),
    ("2. Term", [
        "The tenancy is a fixed term of twelve months starting on 1 March 2026 and ending on 28 February 2027. "
        "After the fixed term the tenancy continues on a rolling monthly basis unless either party ends it.",
    ]),
    ("3. Rent", [
        "The rent is 1,150 pounds per calendar month. Rent is payable in advance on the 1st day of each month by "
        "standing order to the account named in Schedule A.",
        "If rent is more than 14 days late, the Landlord may charge interest at 3% above the Bank of England base rate "
        "on the late amount. The Landlord may review the rent once a year, giving at least one month written notice of any increase.",
    ]),
    ("4. Deposit", [
        "The Tenant pays a security deposit of 1,325 pounds before moving in. The deposit is protected in the Safehold "
        "Deposit Scheme within 30 days of receipt, and the Tenant receives the scheme certificate by email.",
        "At the end of the tenancy the deposit is returned within 10 days of both parties agreeing the amount. "
        "Deductions may be made only for unpaid rent, damage beyond fair wear and tear, missing items, or cleaning "
        "needed to return the property to the condition recorded in the inventory.",
    ]),
    ("5. Bills and utilities", [
        "The Tenant is responsible for electricity, gas, water, broadband and council tax from the start date. "
        "The Landlord pays the building service charge and buildings insurance. The Tenant should arrange contents insurance.",
    ]),
    ("6. Repairs and maintenance", [
        "The Landlord is responsible for repairs to the structure and exterior, the boiler, heating and hot water, "
        "and the electrics and plumbing. Urgent repairs such as a gas leak, flooding or no heating in winter will be "
        "attended within 24 hours of being reported.",
        "The Tenant must report any repair needed promptly using the maintenance line on 0300 555 0142 (a fictional number) "
        "and must keep the property clean, ventilated and free of damp caused by drying clothes indoors without ventilation. "
        "The Tenant replaces light bulbs and smoke alarm batteries.",
    ]),
    ("7. Pets and smoking", [
        "The Tenant may keep one cat or one small dog with the Landlord's written consent, which will not be unreasonably refused. "
        "A pet may require professional carpet cleaning at the end of the tenancy. "
        "Smoking and vaping are not permitted anywhere inside the property or on the balcony.",
    ]),
    ("8. Guests and subletting", [
        "Guests may stay for up to 14 nights in any three-month period. The Tenant must not sublet the property, "
        "or list it on short-stay rental websites, without the Landlord's prior written agreement.",
    ]),
    ("9. Access and inspections", [
        "The Landlord or their agent may inspect the property up to four times a year, giving at least 24 hours written "
        "notice and visiting at a reasonable time of day. In an emergency the Landlord may enter without notice.",
    ]),
    ("10. Ending the tenancy", [
        "During the fixed term, the tenancy can be ended early only by mutual agreement. A break clause allows either party "
        "to end the tenancy after six months by giving two months written notice.",
        "Once the tenancy is rolling monthly, the Tenant must give at least one month written notice and the Landlord must "
        "give at least two months written notice. On the last day the Tenant returns all keys, including the bike store key, "
        "and leaves a forwarding address.",
    ]),
    ("11. Contacts", [
        "Notices may be sent by email to lettings@harbourline.example or by post to the Landlord's office at 2 Quay Street, "
        "Millbrook. The Tenant's email address for notices is recorded in Schedule A.",
    ]),
]


def header(canvas, doc):
    canvas.saveState()
    canvas.setFont("Helvetica", 8)
    canvas.setFillGray(0.45)
    canvas.drawString(20 * mm, A4[1] - 12 * mm, "FICTIONAL SAMPLE DOCUMENT - for demonstrating PDF Chat only")
    canvas.drawRightString(A4[0] - 20 * mm, 12 * mm, f"Page {doc.page}")
    canvas.restoreState()


def build():
    OUT.parent.mkdir(parents=True, exist_ok=True)
    doc = SimpleDocTemplate(str(OUT), pagesize=A4, leftMargin=22 * mm, rightMargin=22 * mm, topMargin=22 * mm,
                            bottomMargin=20 * mm, title="Sample Tenancy Agreement (fictional)", author="PDF Chat sample")
    story = [
        Paragraph("Assured Shorthold Tenancy Agreement", h1),
        Paragraph("A fictional sample. None of the people, places, numbers or companies in this document are real.", note),
        Spacer(1, 6),
    ]
    for i, (title, paras) in enumerate(SECTIONS):
        if title.startswith(("5.", "9.")):
            story.append(PageBreak())
        story.append(Paragraph(title, h2))
        story.extend(Paragraph(p, body) for p in paras)
    doc.build(story, onFirstPage=header, onLaterPages=header)
    print("wrote", OUT)


if __name__ == "__main__":
    build()
