import React from 'react';
import LegalLayout from './LegalLayout';

/*
 * ─────────────────────────────────────────────────────────────────────────────
 * PLACEHOLDER — REPLACE BEFORE THIS PAGE IS PUBLISHED.
 *
 * CONTACT_EMAIL is the address that receives account deletion requests.
 * Put the real address here (for example 'pagalba@example.lt') and nothing
 * else needs to change: the page turns it into a clickable mailto link
 * automatically. While the value has no "@" in it, the page shows it as an
 * obvious placeholder instead of a broken link.
 * ─────────────────────────────────────────────────────────────────────────────
 */
const CONTACT_EMAIL = 'CONTACT_EMAIL_PLACEHOLDER';

const contactIsSet = CONTACT_EMAIL.includes('@');

function ContactEmail() {
  if (!contactIsSet) {
    return (
      <span className="font-mono text-xs font-bold px-1.5 py-0.5 rounded bg-[#E64164]/10 text-[#78003F]">
        {CONTACT_EMAIL}
      </span>
    );
  }

  return (
    <a
      href={`mailto:${CONTACT_EMAIL}`}
      className="font-semibold text-[#78003F] underline decoration-[#E64164]/40 hover:decoration-[#E64164]"
    >
      {CONTACT_EMAIL}
    </a>
  );
}

const CONTENT = {
  lt: {
    label: 'Lietuvių',
    intro:
      'Šiame puslapyje paaiškinta, kaip ištrinti savo SimuFlow paskyrą ir kokie duomenys ištrinami.',
    inAppTitle: '1. Greičiausias būdas — pačioje programėlėje',
    inAppSteps: [
      'Atidarykite SimuFlow programėlę ir prisijunkite.',
      'Eikite į „Nustatymai“ (Settings).',
      'Apačioje pasirinkite „Ištrinti paskyrą“ (Delete account) ir patvirtinkite.',
    ],
    inAppNote:
      'Paskyra ištrinama iš karto, be laukimo. Veiksmo atšaukti nebegalima ir prieigos prie programėlės nebeliks.',
    emailTitle: '2. Jei programėlės nebeturite — parašykite el. paštu',
    emailSteps: [
      'Rašykite iš to el. pašto adreso, kuriuo naudojatės paskyroje — taip žinosime, kad tai tikrai jūs.',
      'Laiške parašykite, kad prašote ištrinti savo SimuFlow paskyrą.',
    ],
    emailAddressLabel: 'Adresas:',
    emailNote:
      'El. paštu galite paprašyti ištrinti ir prisijungimo įrašą, ne tik profilį.',
    deletedTitle: '3. Kas ištrinama',
    deletedIntro: 'Ištrinamas jūsų profilis, o jame:',
    deletedItems: [
      'vardas ir pavardė;',
      'kursas, grupė ir fakultetas (studentams) arba rezidentūros sritis (rezidentams);',
      'pasirinkimas, ar norite gauti naujienas el. paštu.',
    ],
    keptTitle: '4. Ką universitetas gali pasilikti',
    keptIntro: 'Savo apskaitai universitetas gali pasilikti įrašus apie tai, kaip buvo naudojamas centras:',
    keptItems: [
      'dalyvavimo įrašus — kada buvote užsiėmimuose;',
      'simuliatorių naudojimo įrašus — kuriuo simuliatoriumi ir kada dirbote;',
      'pagalbos pokalbio tekstą, jei rašėte į pagalbos langą programėlėje.',
    ],
    keptNote:
      'Kiek laiko šie įrašai saugomi, sprendžia universitetas, kuriam priklauso simuliacijos centras. Jei norite, kad būtų ištrintas ir pagalbos pokalbis, ir prisijungimo įrašas, parašykite el. paštu (2 punktas).',
    timeTitle: '5. Kiek laiko užtrunka',
    timeItems: [
      'Programėlėje — iš karto.',
      'El. paštu — iki 30 dienų nuo laiško gavimo.',
    ],
    privacyTitle: '6. Privatumo politika',
    privacyText: 'Kaip tvarkomi jūsų duomenys, aprašyta čia:',
    privacyLink: 'Privatumo politika',
  },
  en: {
    label: 'English',
    intro:
      'This page explains how to delete your SimuFlow account and what data is deleted.',
    inAppTitle: '1. The fastest way — inside the app',
    inAppSteps: [
      'Open the SimuFlow app and sign in.',
      'Go to Settings.',
      'At the bottom, choose Delete account and confirm.',
    ],
    inAppNote:
      'The account is deleted right away, with no waiting. This cannot be undone and you lose access to the app.',
    emailTitle: '2. If you no longer have the app — ask by e-mail',
    emailSteps: [
      'Write from the e-mail address your account uses, so we know the request is yours.',
      'Say in the message that you are asking for your SimuFlow account to be deleted.',
    ],
    emailAddressLabel: 'Address:',
    emailNote:
      'By e-mail you can also ask for the sign-in record to be removed, not only the profile.',
    deletedTitle: '3. What is deleted',
    deletedIntro: 'Your profile is deleted, and with it:',
    deletedItems: [
      'your name and surname;',
      'your course, group and faculty (students) or your specialty (residents);',
      'your choice about receiving e-mail news.',
    ],
    keptTitle: '4. What the university may keep',
    keptIntro: 'For its own records, the university may keep the rows about how the centre was used:',
    keptItems: [
      'attendance rows — when you were at a session;',
      'simulator-use rows — which simulator you worked on and when;',
      'the text of your support chat, if you wrote in the support window in the app.',
    ],
    keptNote:
      'The university that owns the simulation centre decides how long these rows are kept. If you want the support chat and the sign-in record deleted too, ask by e-mail (step 2).',
    timeTitle: '5. How long it takes',
    timeItems: [
      'In the app — right away.',
      'By e-mail — up to 30 days from the day we receive the message.',
    ],
    privacyTitle: '6. Privacy policy',
    privacyText: 'How your data is handled is described here:',
    privacyLink: 'Privacy Policy',
  },
};

function Steps({ items, ordered = false }) {
  const Tag = ordered ? 'ol' : 'ul';
  return (
    <Tag
      className={`${ordered ? 'list-decimal' : 'list-disc'} list-inside space-y-1`}
    >
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </Tag>
  );
}

function LanguageBlock({ t }) {
  return (
    <div className="space-y-6 text-sm leading-relaxed text-[#414141]/90">
      <div className="text-xs font-extrabold tracking-widest uppercase text-[#78003F]">
        {t.label}
      </div>

      <p>{t.intro}</p>

      <section className="space-y-2">
        <h2 className="text-lg font-extrabold">{t.inAppTitle}</h2>
        <Steps items={t.inAppSteps} ordered />
        <p>{t.inAppNote}</p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-extrabold">{t.emailTitle}</h2>
        <Steps items={t.emailSteps} ordered />
        <p>
          <span className="font-semibold">{t.emailAddressLabel}</span>{' '}
          <ContactEmail />
        </p>
        <p>{t.emailNote}</p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-extrabold">{t.deletedTitle}</h2>
        <p>{t.deletedIntro}</p>
        <Steps items={t.deletedItems} />
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-extrabold">{t.keptTitle}</h2>
        <p>{t.keptIntro}</p>
        <Steps items={t.keptItems} />
        <p>{t.keptNote}</p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-extrabold">{t.timeTitle}</h2>
        <Steps items={t.timeItems} />
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-extrabold">{t.privacyTitle}</h2>
        <p>
          {t.privacyText}{' '}
          <a
            href="/privacy"
            className="font-semibold text-[#78003F] underline decoration-[#E64164]/40 hover:decoration-[#E64164]"
          >
            {t.privacyLink}
          </a>
        </p>
      </section>
    </div>
  );
}

export default function DeleteAccount() {
  return (
    <LegalLayout title="Paskyros ištrynimas · Delete account">
      <div className="space-y-10">
        <LanguageBlock t={CONTENT.lt} />

        <div className="border-t border-[#DCDCDC]/60" />

        <LanguageBlock t={CONTENT.en} />

        <p className="text-xs text-[#414141]/60">
          SimuFlow · <a href="/" className="underline">Pradinis puslapis / Home</a>
        </p>
      </div>
    </LegalLayout>
  );
}
