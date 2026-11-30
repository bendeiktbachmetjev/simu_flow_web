import React from 'react';
import { REGISTRANT_NOTICE } from '../lib/registrantNotice';

/**
 * The registrant notice box with its language toggle and the "I have read" checkbox.
 * Used by the guest page and by the administrator registration; the markup is the guest page's.
 * The language and the checkbox are owned by the page (controlled).
 */
export default function RegistrantNotice({
  lang,
  onLangChange,
  checked,
  onCheckedChange,
  name = 'noticeAccepted',
  required = true,
  disabled = false,
}) {
  const notice = REGISTRANT_NOTICE[lang] ?? REGISTRANT_NOTICE.en;
  const other = lang === 'en' ? 'lt' : 'en';

  return (
    <div
      lang={lang}
      className="bg-[#DCDCDC]/20 rounded-[16px] border border-[#DCDCDC]/60 p-4 space-y-3"
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-sm font-extrabold text-[#414141] pt-1">
          {notice.title}
        </h3>
        <button
          type="button"
          lang={other}
          onClick={() => onLangChange(other)}
          className="shrink-0 px-3 py-1 rounded-full border border-[#DCDCDC] bg-[#FFFFFF] text-xs font-bold text-[#78003F] hover:border-[#78003F]/40 transition-colors"
        >
          {notice.toggle}
        </button>
      </div>
      <p className="text-sm font-medium text-[#414141]/80 leading-relaxed">
        {notice.data}
      </p>
      <p className="text-sm font-medium text-[#414141]/80 leading-relaxed">
        {notice.photo}
      </p>
      <a
        href={notice.href}
        target="_blank"
        rel="noreferrer"
        className="inline-block text-sm font-semibold text-[#78003F] hover:underline"
      >
        {notice.more}
      </a>

      <label className="flex items-start gap-3 select-none pt-1">
        <input
          type="checkbox"
          name={name}
          checked={checked}
          onChange={(e) => onCheckedChange(e.target.checked)}
          disabled={disabled}
          className="mt-1 h-5 w-5 rounded border-[#DCDCDC] text-[#78003F] focus:ring-[#78003F]"
          required={required}
        />
        <span className="text-sm font-semibold text-[#414141]/90 leading-relaxed">
          {notice.checkbox}
        </span>
      </label>
    </div>
  );
}
