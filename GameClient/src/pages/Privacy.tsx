const Privacy = () => {
    return (
        <div className="bg-gray-800/90 rounded-2xl shadow-2xl px-10 py-10 flex flex-col items-center w-full max-w-xxlg">
            <h1 className="text-5xl font-extrabold mb-4 text-blue-300 drop-shadow-lg tracking-wide">Polityka prywatnosci</h1>
            <p className="text-sm text-gray-400 mb-6">Obowiazuje od: 4 maja 2026</p>

            <div className="text-lg text-gray-200 mb-6 text-justify w-full">
                <p>
                    Niniejsza polityka opisuje zasady przetwarzania danych w zwiazku z gra
                    "Tysiac siadany" (dalej: "Gra") prowadzona przez TeaMamut (dalej: "Administrator").
                </p>
            </div>

            <div className="text-lg text-gray-200 mb-6 text-justify w-full">
                <p><strong>1. Administrator danych</strong></p>
                <p>
                    Administratorem danych jest TeaMamut. Kontakt: mnieznanek@gmail.com.
                </p>
            </div>

            <div className="text-lg text-gray-200 mb-6 text-justify w-full">
                <p><strong>2. Zakres danych</strong></p>
                <p>
                    Gra nie wymaga rejestracji. Dane moga obejmowac identyfikatory sesji rozgrywki
                    oraz informacje techniczne niezbedne do dzialania Gry (np. adres IP).
                </p>
            </div>

            <div className="text-lg text-gray-200 mb-6 text-justify w-full">
                <p><strong>3. Cele przetwarzania</strong></p>
                <p>
                    Dane sa przetwarzane w celu zapewnienia dzialania Gry, utrzymania sesji,
                    zapobiegania naduzyciom oraz poprawy jakosci uslugi.
                </p>
            </div>

            <div className="text-lg text-gray-200 mb-6 text-justify w-full">
                <p><strong>4. Podstawa prawna</strong></p>
                <p>
                    Podstawa przetwarzania jest prawnie uzasadniony interes Administratora polegajacy
                    na zapewnieniu dzialania Gry oraz bezpieczenstwa uslugi.
                </p>
            </div>

            <div className="text-lg text-gray-200 mb-6 text-justify w-full">
                <p><strong>5. Okres przechowywania</strong></p>
                <p>
                    Dane techniczne przechowywane sa przez okres niezbedny do zapewnienia dzialania Gry
                    oraz rozwiazywania problemow technicznych.
                </p>
            </div>

            <div className="text-lg text-gray-200 mb-6 text-justify w-full">
                <p><strong>6. Odbiorcy danych</strong></p>
                <p>
                    Dane nie sa sprzedawane ani udostepniane podmiotom trzecim, chyba ze wymaga tego prawo.
                </p>
            </div>

            <div className="text-lg text-gray-200 mb-6 text-justify w-full">
                <p><strong>7. Prawa uzytkownika</strong></p>
                <p>
                    Uzytkownik ma prawo zadac informacji o przetwarzaniu danych oraz zglosic zadanie
                    ich sprostowania lub usuniecia, jezeli ma to zastosowanie.
                </p>
            </div>

            <div className="text-lg text-gray-200 mb-8 text-justify w-full">
                <p><strong>8. Kontakt</strong></p>
                <p>
                    W sprawach dotyczacych prywatnosci prosimy o kontakt: mnieznanek@gmail.com.
                </p>
            </div>

            <p className="text-sm text-gray-400 mt-2">
                <a href="/" className="text-blue-400 hover:underline transition-colors duration-150">
                    Powrot
                </a>
            </p>
        </div>
    )
}

export default Privacy;
