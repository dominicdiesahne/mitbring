import { Card, Page } from '../components/ui'

// Entwurf – vor dem Go-live prüfen lassen und Verantwortlichen/Kontakt eintragen.
export function Privacy() {
  return (
    <Page title="Datenschutz" back>
      <Card className="space-y-3 text-sm leading-relaxed text-stone-700">
        <p className="rounded-lg bg-amber-50 px-2 py-1 text-xs text-amber-900">Entwurf – vor dem Start prüfen lassen.</p>
        <h2 className="text-base font-semibold text-stone-900">Wer ist verantwortlich?</h2>
        <p>[Name, Adresse, E-Mail der verantwortlichen Person eintragen]</p>
        <h2 className="text-base font-semibold text-stone-900">Welche Daten und wofür?</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li><strong>E-Mail-Adresse</strong> – für die Anmeldung per Code.</li>
          <li><strong>Anzeigename</strong> – damit deine Gruppe sieht, wer bestellt und wer einkauft.</li>
          <li><strong>IBAN und Kontoinhaber</strong> (freiwillig) – nur sichtbar für Mitglieder einer laufenden Runde, in der du einkaufst, damit sie dir überweisen können.</li>
          <li><strong>Bestellungen und Beträge</strong> – für Einkaufsliste und Abrechnung.</li>
          <li><strong>Fotos von Kassabons</strong> – zur Abrechnung, sichtbar nur für die Gruppe, nach 90 Tagen automatisch gelöscht.</li>
          <li><strong>Push-Abo des Browsers</strong> (freiwillig) – für Benachrichtigungen.</li>
        </ul>
        <h2 className="text-base font-semibold text-stone-900">Geld</h2>
        <p>Mitbring nimmt kein Geld entgegen und leitet keines weiter. Überweisungen gehen direkt zwischen euren Banken.</p>
        <h2 className="text-base font-semibold text-stone-900">Auftragsverarbeiter</h2>
        <p>Supabase (Datenbank, Login, Speicher), GitHub (Hosting der App), Sentry (Fehlerberichte, ohne personenbezogene Daten).</p>
        <h2 className="text-base font-semibold text-stone-900">Wie lange?</h2>
        <p>Bis du dein Konto löschst. „Konto löschen“ im Profil entfernt Profil, IBAN und Mitgliedschaften sofort. Bon-Fotos werden nach 90 Tagen gelöscht.</p>
        <h2 className="text-base font-semibold text-stone-900">Deine Rechte</h2>
        <p>Auskunft, Berichtigung, Löschung, Einschränkung, Datenübertragbarkeit und Widerspruch. Beschwerden an die Österreichische Datenschutzbehörde (dsb.gv.at).</p>
      </Card>
    </Page>
  )
}
