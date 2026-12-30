import "./styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";

import { createWorkspace } from "./workspace";

const root = document.getElementById("root");
if (!root) throw new Error("Missing application root");

const workspace = createWorkspace();
void workspace.load();
createRoot(root).render(
  <StrictMode>
    <App initialWorkspace={workspace} />
  </StrictMode>,
);
