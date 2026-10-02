import DocPage from "../components/DocPage";

const Privacy = () => {
    return (
        <DocPage title="Polityka prywatnosci" subtitle="Obowiazuje od: 4 maja 2026">
            <p>
                Niniejsza polityka opisuje zasady przetwarzania danych w zwiazku z gra
                "Tysiac siadany" (dalej: "Gra") prowadzona przez TeaMamut (dalej: "Administrator").
            </p>

            <h2>1. Administrator danych</h2>
            <p>
                Administratorem danych jest TeaMamut. Kontakt: mnieznanek@gmail.com.
            </p>

            <h2>2. Zakres danych</h2>
            <p>
                Gra dziala bez konta. Opcjonalne konto moze przechowywac pseudonim, identyfikator
                Discord, adres awatara Discord oraz klucz publiczny passkey (WebAuthn). Hasla nie sa
                zapisywane. Po zakonczonej partii zapisywany jest sklad, wynik i powiazanie z kontem,
                jesli gracz byl zalogowany. Aktywny stol i logi rozgrywek pozostaja w plikach na serwerze.
                Dane techniczne moga obejmowac identyfikator sesji oraz adres IP.
            </p>

            <h2>3. Cele przetwarzania</h2>
            <p>
                Dane sa przetwarzane w celu zapewnienia dzialania Gry, utrzymania sesji,
                zapobiegania naduzyciom oraz poprawy jakosci uslugi.
            </p>

            <h2>4. Podstawa prawna</h2>
            <p>
                Podstawa przetwarzania jest prawnie uzasadniony interes Administratora polegajacy
                na zapewnieniu dzialania Gry oraz bezpieczenstwa uslugi.
            </p>

            <h2>5. Okres przechowywania</h2>
            <p>
                Dane techniczne przechowywane sa przez okres niezbedny do zapewnienia dzialania Gry
                oraz rozwiazywania problemow technicznych.
            </p>

            <h2>6. Odbiorcy danych</h2>
            <p>
                Dane nie sa sprzedawane ani udostepniane podmiotom trzecim, chyba ze wymaga tego prawo.
            </p>

            <h2>7. Prawa uzytkownika</h2>
            <p>
                Uzytkownik ma prawo zadac informacji o przetwarzaniu danych oraz zglosic zadanie
                ich sprostowania lub usuniecia, jezeli ma to zastosowanie.
            </p>

            <h2>8. Kontakt</h2>
            <p>
                W sprawach dotyczacych prywatnosci prosimy o kontakt: mnieznanek@gmail.com.
            </p>
        </DocPage>
    )
}

export default Privacy;
