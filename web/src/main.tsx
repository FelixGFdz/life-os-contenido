import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "./estilos.css";
import { App } from "./App.tsx";
import { Avisos } from "./componentes/base.tsx";
createRoot(document.getElementById("raiz")!).render(<StrictMode><BrowserRouter><Avisos><App /></Avisos></BrowserRouter></StrictMode>);
