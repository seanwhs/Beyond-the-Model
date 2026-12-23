import { Route, Routes } from "react-router-dom";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { HomePage } from "@/pages/home";
import { LearnHubPage } from "@/pages/learn";
import { BookPage } from "@/pages/book";
import { WorkbookPage } from "@/pages/workbook";
import { TutorialsPage } from "@/pages/tutorials";
import { GamePage } from "@/pages/game";
import { LibraryPage } from "@/pages/library";
import { SearchPage } from "@/pages/search";
import { AboutPage } from "@/pages/about";
import { NotFoundPage } from "@/pages/not-found";

export default function App() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="flex-1">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/learn" element={<LearnHubPage />} />
          <Route path="/learn/book" element={<BookPage />} />
          <Route path="/learn/book/*" element={<BookPage />} />
          <Route path="/learn/workbook" element={<WorkbookPage />} />
          <Route path="/learn/workbook/*" element={<WorkbookPage />} />
          <Route path="/tutorials" element={<TutorialsPage />} />
          <Route path="/tutorials/*" element={<TutorialsPage />} />
          <Route path="/game" element={<GamePage />} />
          <Route path="/library" element={<LibraryPage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>
      <SiteFooter />
    </div>
  );
}
