// Class strings shared by the sign-in page, the administrator gate and the registration
// screens, so the cards, inputs and buttons look the same everywhere.

export const RING = 'focus:outline-none focus-visible:ring-2 focus-visible:ring-[#78003F]/40';

// Full-page background with a centred card (the gate's cards).
export const PAGE_CLASS =
  'min-h-screen flex items-center justify-center bg-gradient-to-b from-[#FFFFFF] via-[#DCDCDC]/20 to-[#FFFFFF] p-4';
export const CARD_CLASS =
  'max-w-md w-full bg-[#FFFFFF] rounded-[24px] shadow-[0_8px_20px_rgba(65,65,65,0.08)] border border-[#DCDCDC]/60 p-8 text-center';
export const PRIMARY_BUTTON_CLASS = `w-full px-4 py-3 rounded-full bg-gradient-to-br from-[#78003F] to-[#E64164] text-white font-bold hover:opacity-90 transition-opacity ${RING}`;
export const SECONDARY_BUTTON_CLASS = `inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold border border-[#DCDCDC] bg-[#FFFFFF] text-[#414141]/80 hover:bg-[#DCDCDC]/20 transition-colors ${RING}`;

// Forms (the sign-in page's look).
export const FORM_CARD_CLASS =
  'bg-[#FFFFFF] rounded-[24px] shadow-[0_8px_20px_rgba(65,65,65,0.08)] border border-[#DCDCDC]/60 p-8';
export const LABEL_CLASS = 'block text-sm font-bold text-[#414141] mb-1.5';
const INPUT_BASE =
  'w-full py-3 rounded-[16px] border border-transparent bg-[#DCDCDC]/40 text-[#414141] font-medium placeholder:text-[#414141]/40 focus:outline-none focus:ring-2 focus:ring-[#78003F] focus:bg-[#DCDCDC]/30 transition-all disabled:opacity-70';
/** An input with an icon on the left. */
export const ICON_INPUT_CLASS = `${INPUT_BASE} pl-10 pr-4`;
/** An input without an icon. */
export const INPUT_CLASS = `${INPUT_BASE} px-4`;
export const INPUT_ICON_CLASS = 'w-4 h-4 text-[#414141]/50 absolute left-3 top-1/2 -translate-y-1/2';
export const SUBMIT_BUTTON_CLASS =
  'w-full bg-gradient-to-br from-[#78003F] to-[#E64164] text-white font-bold py-3.5 rounded-full transition-all shadow-[0_8px_20px_rgba(65,65,65,0.08)] flex items-center justify-center gap-3 disabled:opacity-70 active:scale-[0.98]';
export const OUTLINE_BUTTON_CLASS =
  'w-full bg-[#FFFFFF] border border-[#DCDCDC] hover:bg-[#DCDCDC]/20 text-[#414141] font-bold py-3.5 rounded-[16px] transition-all shadow-sm flex items-center justify-center gap-3 disabled:opacity-70';
export const ERROR_BOX_CLASS =
  'bg-[#E64164]/10 text-[#E64164] text-sm font-semibold p-4 rounded-[16px] border border-[#E64164]/20';
export const INFO_BOX_CLASS =
  'bg-[#DCDCDC]/30 text-[#414141] text-sm font-semibold p-4 rounded-[16px] border border-[#DCDCDC]/60';
export const QUIET_LINK_CLASS =
  'text-sm font-semibold text-[#78003F] hover:text-[#E64164] transition-colors focus:outline-none focus-visible:underline';
export const CHECKBOX_CLASS = 'mt-1 h-5 w-5 shrink-0 rounded border-[#DCDCDC] text-[#78003F] focus:ring-[#78003F]';
