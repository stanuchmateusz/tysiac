import { SUIT_ICONS } from "../utils/CardUtils";
import DocPage from "../components/DocPage";

const Rules = () => {
    return (
        <DocPage title="Zasady">
            <p className="text-lg text-ink">
                "Tysiąc siadnay" to gra karciana dla 4 graczy, rozdzielnych na dwie równe drużyny.
                Celem jest zdobycie <strong>1000 punktów</strong> przez jedną z drużyn.
            </p>
            <p>
                Gracze z drużyny siedzą naprzeciwko siebie. Punkty nie liczą się indywidualnie, lecz drużynowo. Gra polega na licytacji, rozdawaniu kart i grze w karty. Poniżej przedstawione są zasady gry oraz punktacja.
            </p>

            <h2>Fazy gry</h2>
            <p><strong>Rozdanie kart: </strong>Każdy z graczy dostaje po 5 kart. Pozostałe 4 idą do tak zwanego Musika</p>
            <p><strong>Faza licytacji: </strong> Gracze mogą podbijać stawkę lub spasować. Licytacja kończy się, gdy wszyscy gracze spasują lub gdy jedna z drużyn osiągnie minimalną stawkę.
                Zależnie od ustawień gry, po otrzymaniu kart można podnieść stawkę. <i>jesli gramy "ile się ugra" faza ta zostaje pominięta.</i>
            </p>
            <p><strong>Rozdanie: </strong>Zwycięzca licytacji musi rozdać pozostałym graczom po jednej karcie, tak aby każdy miał po 6 kart.</p>
            <p><strong>Gra: </strong>Zaczyna osoba, która wygrała licytację, kładzie kartę na środek, a pozostałe osoby (kolejność jest zgonda z ruchem wskazówek zegara) muszą spróbować wygrać rozdanie. O zasadach i punktacji możesz przeczytać <a href="#wintakerules">poniżej</a>.
                Osoba która wygra rozdanie, zaczyna następne, ten sam proces powtarza się do momentu, gdy wszyscy gracze stracą wszystkie karty.
            </p>
            <p><strong>Podliczanie punktów: </strong>Po zakończeniu rundy, podliczne są punkty dla obu drużyn. Jeśli drużyna która wygrała licytację, nie zdobyła zakładanej ilości punktów, otrzynują karę w postaci ujemnych punktów równą zakładanej wartości. Punktowanie przebiega wedle poniższej skali.</p>

            <div id="wintakerules" className="grid grid-cols-1 sm:grid-cols-2 gap-6 !mt-6">
                <div>
                    <h2 className="!mt-0 mb-2">Wartość kart</h2>
                    <table className="data-table panel-section overflow-hidden text-ink">
                        <thead>
                            <tr>
                                <th className="text-left">Karta</th>
                                <th className="text-right">Wartość</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr><td>As</td><td className="text-right">11</td></tr>
                            <tr><td>10</td><td className="text-right">10</td></tr>
                            <tr><td>Król</td><td className="text-right">4</td></tr>
                            <tr><td>Dama</td><td className="text-right">3</td></tr>
                            <tr><td>Walet</td><td className="text-right">2</td></tr>
                            <tr><td>9</td><td className="text-right">0</td></tr>
                        </tbody>
                    </table>
                </div>

                <div>
                    <h2 className="!mt-0 mb-2">Meldunki</h2>
                    <table className="data-table panel-section overflow-hidden text-ink">
                        <thead>
                            <tr>
                                <th className="text-left">Kolor</th>
                                <th className="text-right">Wartość</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr><td><span className="text-wine">{SUIT_ICONS[3]}</span> Kier</td><td className="text-right">100</td></tr>
                            <tr><td><span className="text-wine">{SUIT_ICONS[4]}</span> Karo</td><td className="text-right">80</td></tr>
                            <tr><td>{SUIT_ICONS[2]} Trefl</td><td className="text-right">60</td></tr>
                            <tr><td>{SUIT_ICONS[1]} Pik</td><td className="text-right">40</td></tr>
                        </tbody>
                    </table>
                </div>
            </div>

            <p>
                Wartości punktów są zaokrąglane do 10 <strong>PO SPRAWDZENIU CZY WYNIK JEST WYŻSZY/RÓWNY licytacji</strong>
            </p>
            <p>
                <strong>Zasady melodwania:</strong> Meldunkiem nazywamy parę damy i króla tego samego koloru. W klasycznej wersji gry, meldować można wychodząc damą mając króla na ręce, tylko zaczynając kolejkę. Natomiast w wersji siadanej można meldować na przeciwniku. To znaczy że jeżeli osoba przed tobą zagra damę, a ty posiadasz króla tego samego koloru, możesz zameldować. Nowy meldunek liczy się od następnej rundy.
            </p>
        </DocPage>)
}
export default Rules;
