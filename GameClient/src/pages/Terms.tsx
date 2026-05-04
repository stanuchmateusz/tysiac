const Terms = () => {
    return (
        <div className="bg-gray-800/90 rounded-2xl shadow-2xl px-10 py-10 flex flex-col items-center w-full max-w-xxlg">
            <h1 className="text-5xl font-extrabold mb-4 text-blue-300 drop-shadow-lg tracking-wide">Regulamin</h1>
            <p className="text-sm text-gray-400 mb-6">Obowiazuje od: 4 maja 2026</p>

            <div className="text-lg text-gray-200 mb-6 text-justify w-full">
                <p>
                    Niniejszy regulamin dotyczy gry "Tysiac siadany" (dalej: "Gra")
                    prowadzonej przez TeaMamut (dalej: "Administrator").
                    Korzystanie z Gry oznacza akceptacje ponizszych zasad.
                </p>
            </div>

            <div className="text-lg text-gray-200 mb-6 text-justify w-full">
                <p><strong>1. Warunki korzystania</strong></p>
                <p>
                    Gra jest dostepna dla uzytkownikow, ktorzy akceptuja niniejszy regulamin.
                    Uzytkownik zobowiazuje sie do korzystania z Gry zgodnie z prawem i dobrymi obyczajami.
                </p>
            </div>

            <div className="text-lg text-gray-200 mb-6 text-justify w-full">
                <p><strong>2. Konto i rozgrywka</strong></p>
                <p>
                    Gra moze byc uruchamiana bez tworzenia konta. Wszelkie podane dane musza byc prawdziwe
                    i aktualne. Administrator moze blokowac dostep w przypadku naduzyc.
                </p>
            </div>

            <div className="text-lg text-gray-200 mb-6 text-justify w-full">
                <p><strong>3. Zasady fair play</strong></p>
                <p>
                    Zabronione jest korzystanie z narzedzi automatyzujacych rozgrywke, ingerencja w kod Gry
                    oraz dzialania zaklocajace rozgrywke innych uzytkownikow.
                </p>
            </div>

            <div className="text-lg text-gray-200 mb-6 text-justify w-full">
                <p><strong>4. Odpowiedzialnosc</strong></p>
                <p>
                    Administrator doklada staran, aby Gra dzialala poprawnie, jednak nie gwarantuje
                    nieprzerwanego dostepu ani braku bledow. Administrator nie ponosi odpowiedzialnosci
                    za szkody wynikajace z korzystania z Gry.
                </p>
            </div>

            <div className="text-lg text-gray-200 mb-6 text-justify w-full">
                <p><strong>5. Zmiany regulaminu</strong></p>
                <p>
                    Administrator moze zmienic regulamin z waznych powodow, informujac o tym w Grze.
                    Dalsze korzystanie z Gry po zmianach oznacza ich akceptacje.
                </p>
            </div>

            <div className="text-lg text-gray-200 mb-8 text-justify w-full">
                <p><strong>6. Kontakt</strong></p>
                <p>
                    W sprawach dotyczacych regulaminu mozna kontaktowac sie pod adresem:
                    mnieznanek@gmail.com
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

export default Terms;
