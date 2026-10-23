import DocPage from "../components/DocPage";
import { Link } from "react-router-dom";

const Privacy = () => {
    return (
        <DocPage title="Polityka prywatności" subtitle="Obowiązuje od: 6 października 2026">
            <p>
                Niniejsza Polityka prywatności wyjaśnia, jakie dane osobowe zbieramy, w jakich celach je przetwarzamy
                oraz jakie prawa przysługują użytkownikom w związku z korzystaniem z gry karcianej online "Tysiąc siadany"
                (dalej: "Gra"), prowadzonej przez TeaMamut (dalej: "Administrator").
            </p>

            <h2>1. Administrator danych</h2>
            <p>
                Administratorem danych osobowych jest TeaMamut. W sprawach związanych z ochroną danych osobowych,
                realizacją praw lub pytań dotyczących prywatności można kontaktować się pod adresem e-mail:
                <strong> mnieznanek@gmail.com</strong>.
            </p>

            <h2>2. Zakres i kategorie przetwarzanych danych</h2>
            <p>
                Gra została zaprojektowana z poszanowaniem zasady minimalizacji danych (Privacy by Design).
                Korzystanie z podstawowej rozgrywki jest możliwe w trybie gościa, bez konieczności rejestracji.
            </p>
            <h3>A. Rozgrywka w trybie gościa:</h3>
            <ul>
                <li>Pseudonim tymczasowy podany przed dołączeniem do stołu,</li>
                <li>Lokalne pliki cookies i pamięć przeglądarki (localStorage) służące do zapamiętania preferencji (głośność, wielkość kart, wybrany zwierzak awatara, odblokowane skórki kart),</li>
                <li>Tymczasowy identyfikator sesji i połączenia SignalR oraz adres IP (do celów technicznych i sieciowych).</li>
            </ul>
            <h3>B. Zarejestrowane konto użytkownika:</h3>
            <ul>
                <li><strong>Pseudonim:</strong> unikalna nazwa konta wyświetlana w grze i w tabeli rankingu,</li>
                <li><strong>Adres e-mail:</strong> opcjonalnie podawany przy rejestracji tradycyjnej lub pobierany z konta Google (jeśli wyrażono zgodę),</li>
                <li><strong>Hasło:</strong> przechowywane wyłącznie w postaci bezpiecznego skrótu kryptograficznego (hasła w tekście jawnym nigdy nie są zapisywane),</li>
                <li><strong>Logowanie przez Google / Discord:</strong> identyfikator tożsamości u dostawcy (Google Subject ID, Discord User ID) oraz adres zdjęcia profilowego,</li>
                <li><strong>Klucze dostępu (Passkeys / WebAuthn):</strong> identyfikator poświadczenia i klucz publiczny. Dane biometryczne (odcisk palca, skan twarzy) pozostają wyłącznie w bezpiecznej enklawie Twojego urządzenia i nigdy nie są przesyłane na nasz serwer,</li>
                <li><strong>Awatar gracza:</strong> zewnętrzny adres URL zdjęcia (z konta Google lub Discord) bądź identyfikator wybranego predefiniowanego zwierzaka,</li>
                <li><strong>Historia i statystyki gier:</strong> historia ukończonych partii, liczba zwycięstw, zdobyte punkty oraz pozycje w rankingu powiązane z kontem.</li>
            </ul>

            <h2>3. Cele i podstawy prawne przetwarzania (RODO)</h2>
            <p>
                Dane osobowe przetwarzane są zgodnie z Rozporządzeniem Parlamentu Europejskiego i Rady (UE) 2016/679 (RODO):
            </p>
            <ul>
                <li><strong>Świadczenie usługi Gry i utrzymanie konta (art. 6 ust. 1 lit. b RODO):</strong> umożliwienie rozgrywki wieloosobowej w czasie rzeczywistym, logowanie, zapamiętywanie postępów i statystyk.</li>
                <li><strong>Prawnie uzasadniony interes Administratora (art. 6 ust. 1 lit. f RODO):</strong> zapewnienie stabilności i bezpieczeństwa infrastruktury, wykrywanie oszustw i nadużyć (anti-cheat), obsługa zapytań użytkowników.</li>
                <li><strong>Zgoda użytkownika (art. 6 ust. 1 lit. a RODO):</strong> w przypadku powiązania zewnętrznych kont społecznościowych (Google, Discord).</li>
            </ul>

            <h2>4. Zarządzanie awatarem i wizerunkiem w Grze</h2>
            <p>
                Użytkownik ma pełną swobodę decydowania o swoim awatarze. W panelu <Link to="/profile" className="link">Profilu</Link> można w każdej chwili:
            </p>
            <ul>
                <li>Zastąpić awatar z Google lub Discorda wybranym zwierzakiem z dostępnej galerii,</li>
                <li>Trwale usunąć awatar (wówczas przy stole wyświetlana jest grafika domyślna lub inicjał).</li>
            </ul>

            <h2>5. Prawo do usunięcia danych i konta (Prawo do bycia zapomnianym)</h2>
            <p>
                Zgodnie z art. 17 RODO użytkownik ma prawo do trwałego usunięcia swoich danych osobowych ("prawo do bycia zapomnianym").
            </p>
            <p>
                Wdrożyliśmy zautomatyzowaną, natychmiastową procedurę usunięcia konta:
            </p>
            <ul>
                <li>W zakładce <Link to="/profile" className="link">Profil gracza</Link> dostępna jest dedykowana sekcja <em>"Strefa niebezpieczna — Usuwanie konta"</em>.</li>
                <li>Kliknięcie przycisku <strong>Usuń konto</strong> i potwierdzenie decyzji powoduje natychmiastowe i bezpowrotne skasowanie Twojego konta z bazy danych serwera.</li>
                <li>Wraz z kontem bezpowrotnie kasowane są: adres e-mail, hasło, klucze passkey, powiązania z Google i Discordem oraz awatar.</li>
                <li>Wpisy dotyczące Twojego udziału w historycznych meczach zostają trwale zanonimizowane (identyfikator konta zostaje usunięty), co pozwala zachować spójność historii rozgrywek dla pozostałych uczestników stołu bez powiązania z Twoją tożsamością.</li>
            </ul>

            <h2>6. Odbiorcy danych i transfer poza EOG</h2>
            <p>
                Dane osobowe nie są sprzedawane ani przekazywane podmiotom marketingowym. Dane mogą być powierzane jedynie podmiotom świadczącym usługi hostingowe i serwerowe niezbędne do utrzymania Gry.
                W przypadku korzystania z logowania przez Google lub Discord, uwierzytelnianie odbywa się zgodnie z politykami prywatności tych dostawców.
            </p>

            <h2>7. Prawa użytkownika</h2>
            <p>
                Każdemu użytkownikowi przysługują następujące prawa:
            </p>
            <ul>
                <li>Prawo dostępu do swoich danych oraz otrzymania ich kopii,</li>
                <li>Prawo do sprostowania (poprawiania) nieprawidłowych lub nieaktualnych danych (np. zmiana pseudonimu lub e-maila w profilu),</li>
                <li>Prawo do usunięcia danych (prawo do bycia zapomnianym) – realizowane automatycznie w panelu profilu,</li>
                <li>Prawo do ograniczenia przetwarzania danych oraz prawo do wniesienia sprzeciwu,</li>
                <li>Prawo do wniesienia skargi do organu nadzorczego (Prezesa Urzędu Ochrony Danych Osobowych w Polsce).</li>
            </ul>

            <h2>8. Kontakt</h2>
            <p>
                W razie pytań dotyczących niniejszej polityki prywatności prosimy o kontakt pod adresem:
                <strong> mnieznanek@gmail.com</strong>.
            </p>
        </DocPage>
    );
};

export default Privacy;
