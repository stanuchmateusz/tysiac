const Footer = () => {
    return (
        <footer className="py-4 text-paper/60">
            <div className="container mx-auto text-center">
                <p className="text-sm">
                    &copy; {new Date().getFullYear()} Tysiąc siadany.
                </p>
            </div>
        </footer>
    );
}
export default Footer;
