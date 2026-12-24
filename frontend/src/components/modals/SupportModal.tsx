import { useState } from "react";
import { Check, Copy, ExternalLink, Heart, Star, X } from "lucide-react";
import { useT } from "../../i18n";
import { openExternalUrl } from "../../utils/openExternal";
import { Modal } from "./Modal";

const GITHUB_REPO_URL = "https://github.com/krl76/GitCheckCommits";

const WALLETS = [
  {
    id: "trc20",
    label: "USDT (TRC-20) / TRX",
    address: "TAptNkqTNKFEdSrQs1h95PRCKcUWHnxuy2",
  },
  {
    id: "ton",
    label: "TON / USDT (TON)",
    address: "UQB0h_Gs3HIf4EeXoZ-GnGuSddBvXbDjEMRC2-UjHy3uSwde",
  },
] as const;

export function SupportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!open) return null;

  const handleCopy = async (id: string, address: string) => {
    try {
      await navigator.clipboard?.writeText(address);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 2000);
    } catch {
      // Ignore clipboard permission errors in restricted contexts
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={t("supportTitle")} panelClassName="max-w-md">
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-lg bg-[var(--bg-surface)] border border-[var(--border-default)] p-5 space-y-4 text-xs"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-xs font-semibold flex items-center gap-1">
              <Heart className="w-4 h-4 text-[var(--accent)]" />
              {t("supportTitle")}
            </h2>
            <p className="text-[var(--text-muted)] leading-relaxed">{t("supportDesc")}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("close")}
            className="min-h-7 px-2 text-xs rounded-md hover:bg-[var(--bg-elevated)] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <a
          href={GITHUB_REPO_URL}
          target="_blank"
          rel="noreferrer"
          onClick={(e) => {
            e.preventDefault();
            openExternalUrl(GITHUB_REPO_URL);
          }}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-md bg-[var(--accent-solid)] hover:bg-[var(--accent-solid-hover)] text-[var(--accent-fg)] font-medium transition-colors"
        >
          <Star className="w-4 h-4 fill-current" />
          <span>{t("starOnGitHub")}</span>
          <ExternalLink className="w-3.5 h-3.5 opacity-80" />
        </a>

        <div className="pt-3 border-t border-[var(--border-default)] space-y-2">
          <div className="text-2xs font-medium text-[var(--text-muted)]">{t("donateHint")}</div>
          {WALLETS.map((wallet) => {
            const isCopied = copiedId === wallet.id;
            return (
              <div
                key={wallet.id}
                className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-[var(--text-primary)]">{wallet.label}</span>
                  <button
                    type="button"
                    onClick={() => void handleCopy(wallet.id, wallet.address)}
                    aria-label={`${t("copyAddress")} ${wallet.label}`}
                    className="min-h-7 px-2 text-xs rounded-md inline-flex items-center gap-1 border border-[var(--border-default)] hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
                  >
                    {isCopied ? (
                      <>
                        <Check className="w-3 h-3 text-[var(--stat-add)]" />
                        <span className="text-[var(--stat-add)]">{t("copied")}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>{t("copyAddress")}</span>
                      </>
                    )}
                  </button>
                </div>
                <div className="font-mono text-2xs text-[var(--text-muted)] break-all select-all">
                  {wallet.address}
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="min-h-8 px-3 text-xs rounded-md border border-[var(--border-default)] hover:bg-[var(--bg-elevated)]"
          >
            {t("close")}
          </button>
        </div>
      </div>
    </Modal>
  );
}
