export default function NotFound() {
    return (
        <div className="flex flex-col items-center justify-center min-h-screen w-full p-4">
            <div className="panel panel-framed px-10 py-12 flex flex-col items-center animate-fade-in w-full max-w-md text-center">
                <div className="eyebrow mb-1">Błąd 404</div>
                <h1 className="title text-4xl text-ink mb-3">Nie ma takiego stołu</h1>
                <p className="text-ink-soft mb-8">Strona, której szukasz, nie istnieje.</p>
                <a href="/" className="btn btn-primary">Wróć na stronę główną</a>
            </div>
        </div>
    );
}
