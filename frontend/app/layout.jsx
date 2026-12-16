import "./globals.css";
import { ConnectivityModeProvider } from "../components/ConnectivityMode";

export const metadata = {
  title: "Solar Document Scrutiny",
  description: "Enterprise document review and validation",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body><ConnectivityModeProvider>{children}</ConnectivityModeProvider></body>
    </html>
  );
}
