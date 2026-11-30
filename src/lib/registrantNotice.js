// The "Information for registrants" text, shared by the guest page (/guest/register) and the
// administrator registration in /admin. It is the same notice and version as in the app, so
// change the text and the version there and here together. The guest page saves the version
// with the registration (guests.notice_version); the admin registration stores it in
// notice_acknowledgements (migration 042). The database stamps the time itself.
export const REGISTRANT_NOTICE_VERSION = '2026-10-13';

export const REGISTRANT_NOTICE = {
  en: {
    toggle: 'Lietuviškai',
    title: 'Information for registrants',
    data: 'The personal data you provide when registering is processed to register participants and to organise and keep records of activities. The data controller is Vilnius University. The data is processed in accordance with the General Data Protection Regulation and other applicable laws.',
    photo: 'Activities may be photographed and filmed. Photos and videos may be used to document the project, to report on it and to publicise it.',
    more: 'More about how personal data is processed',
    href: '/privacy?lang=en',
    checkbox: 'I have read this information',
  },
  lt: {
    toggle: 'English',
    title: 'Informacija besiregistruojantiems',
    data: 'Registracijos metu pateikti asmens duomenys tvarkomi dalyvių registracijos, veiklų organizavimo ir apskaitos tikslais. Asmens duomenų valdytojas – Vilniaus universitetas. Duomenys tvarkomi vadovaujantis Bendruoju duomenų apsaugos reglamentu ir kitais galiojančiais teisės aktais.',
    photo: 'Veiklų metu gali būti fotografuojama ir filmuojama. Vaizdo medžiaga gali būti naudojama projekto dokumentavimo, atsiskaitymo ir viešinimo tikslais.',
    more: 'Išsamiau apie asmens duomenų tvarkymą',
    href: '/privacy?lang=lt',
    checkbox: 'Susipažinau su pateikta informacija',
  },
};
