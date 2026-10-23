import DocPage from "../components/DocPage";
import { Link } from "react-router-dom";

const Terms = () => {
    return (
        <DocPage title="Regulamin" subtitle="Obowiązuje od: 6 października 2026">
            <p>
                Niniejszy regulamin określa zasady korzystania z gry karcianej online "Tysiąc siadany" (dalej: "Gra")
                dostępnej w serwisie prowadzonym przez TeaMamut (dalej: "Administrator").
                Korzystanie z Gry oznacza akceptację poniższych zasad.
            </p>

            <h2>1. Warunki ogólne i dostęp do Gry</h2>
            <p>
                Gra jest dostępna dla wszystkich użytkowników sieci Internet akceptujących niniejszy regulamin.
                Korzystanie z podstawowych funkcji Gry jest bezpłatne i nie wymaga instalowania dodatkowego oprogramowania.
                Użytkownik zobowiązuje się do korzystania z Gry zgodnie z obowiązującym prawem, zasadami współżycia społecznego oraz dobrymi obyczajami.
            </p>

            <h2>2. Konto użytkownika i metody logowania</h2>
            <p>
                Rozgrywka w Grze może być prowadzona w trybie gościa (bez rejestracji) lub po utworzeniu opcjonalnego konta gracza.
                Konto umożliwia m.in. zachowywanie historii rozegranych partii, statystyk oraz udział w rankingu.
            </p>
            <p>
                Dostępne są następujące metody uwierzytelniania:
            </p>
            <ul>
                <li><strong>Hasło tradycyjne:</strong> rejestracja za pomocą unikalnego pseudonimu, hasła oraz opcjonalnego adresu e-mail.</li>
                <li><strong>Klucze dostępu (Passkeys / WebAuthn):</strong> nowoczesne, bezhasłowe logowanie biometryczne lub sprzętowe oparte na standardzie FIDO2.</li>
                <li><strong>Logowanie zewnętrzne (Google, Discord):</strong> logowanie za pośrednictwem zewnętrznych dostawców tożsamości z wykorzystaniem protokołów OAuth.</li>
            </ul>
            <p>
                Użytkownik jest odpowiedzialny za zachowanie poufności swoich danych dostępowych. Niedozwolone jest udostępnianie konta osobom trzecim
                ani podejmowanie prób nieautoryzowanego dostępu do kont innych graczy.
            </p>

            <h2>3. Pseudonim i awatar</h2>
            <p>
                Gracz wybiera pseudonim (o długości od 3 do 25 znaków) oraz awatar reprezentujący go przy stole.
                Zabronione jest stosowanie pseudonimów o charakterze wulgarnym, obraźliwym, naruszającym prawa osób trzecich lub podszywających się pod Administratora bądź innych graczy.
            </p>
            <p>
                Awatar może pochodzić z powiązanego konta zewnętrznego (Google, Discord) lub zostać wybrany z biblioteki predefiniowanych grafik zwierzaków.
                Użytkownik ma pełne prawo w dowolnym momencie zmienić swój awatar lub całkowicie go usunąć w ustawieniach profilu.
            </p>

            <h2>4. Zasady fair play</h2>
            <p>
                Uczestnicy zobowiązani są do kulturalnej rozgrywki i przestrzegania zasad fair play. Zabronione jest:
            </p>
            <ul>
                <li>Korzystanie z botów, skryptów, modyfikacji klienta oraz oprogramowania automatyzującego podejmowanie decyzji w Grze,</li>
                <li>Celowe zakłócanie przebiegu rozgrywek innych graczy (np. celowe przedłużanie tur, przedwczesne opuszczanie stołu ze złośliwych pobudek),</li>
                <li>Wykorzystywanie błędów oprogramowania (tzw. exploitów) w celu uzyskania nienależnej przewagi w rankingu.</li>
            </ul>

            <h2>5. Usunięcie konta i rozwiązanie umowy</h2>
            <p>
                Użytkownik może w każdej chwili, bez podawania przyczyny i bez ponoszenia jakichkolwiek opłat, usunąć swoje konto.
            </p>
            <p>
                Opcja trwałego usunięcia konta jest dostępna bezpośrednio w panelu użytkownika (<Link to="/profile" className="link">Profil gracza</Link>).
                Usunięcie konta skutkuje natychmiastowym i bezpowrotnym skasowaniem profilu, danych logowania, powiązań z dostawcami zewnętrznymi
                oraz zanonimizowaniem wpisów użytkownika w historii rozgrywek (zgodnie z postanowieniami <Link to="/privacy" className="link">Polityki prywatności</Link>).
            </p>

            <h2>6. Odpowiedzialność Administratora</h2>
            <p>
                Administrator dokłada wszelkich starań, aby Gra działała w sposób ciągły, stabilny i bezpieczny, jednak usługa świadczona jest w stanie
                "takim, w jakim jest" (as is). Administrator nie gwarantuje nieprzerwanego dostępu do serwerów i nie ponosi odpowiedzialności
                za przerwy techniczne, awarie sieciowe czy utratę danych wynikającą z działania siły wyższej lub przyczyn niezależnych.
            </p>

            <h2>7. Zmiany regulaminu</h2>
            <p>
                Administrator zastrzega sobie prawo do wprowadzania zmian w niniejszym regulaminie z ważnych przyczyn (np. zmiany przepisów prawa,
                wprowadzenie nowych funkcji w Grze, poprawa bezpieczeństwa). O istotnych zmianach użytkownicy zostaną poinformowani w interfejsie Gry.
            </p>

            <h2>8. Kontakt</h2>
            <p>
                Wszelkie pytania, uwagi oraz zgłoszenia dotyczące działania Gry i postanowień regulaminu można kierować drogą elektroniczną na adres:
                <strong> mnieznanek@gmail.com</strong>.
            </p>
        </DocPage>
    );
};

export default Terms;
