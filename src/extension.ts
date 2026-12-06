import * as vscode from "vscode";
import { runNinit } from "./commands/ninit";
import { runGenerateBackend } from "./commands/initialize";
import { runAddModule, runGenerateAuth } from "./commands/modules";
import { runAddUtilities } from "./commands/utilities";
import { runGenerateComponent, runSetupSwagger } from "./commands/generate-component";
import {
  GeneratorsTreeProvider,
  ProjectActionsTreeProvider,
  SnippetsExplorerTreeProvider,
  insertSnippetCommand
} from "./views/sidebar-provider";
import type { ComponentType } from "./generator/component-generator";

export function activate(context: vscode.ExtensionContext): void {
  const generatorsProvider = new GeneratorsTreeProvider();
  const projectActionsProvider = new ProjectActionsTreeProvider();
  const snippetsExplorerProvider = new SnippetsExplorerTreeProvider(context);

  context.subscriptions.push(
    // Tree Views
    vscode.window.registerTreeDataProvider("nodejs-snippets-ai.generatorsView", generatorsProvider),
    vscode.window.registerTreeDataProvider("nodejs-snippets-ai.projectActionsView", projectActionsProvider),
    vscode.window.registerTreeDataProvider("nodejs-snippets-ai.snippetsExplorerView", snippetsExplorerProvider),

    // Commands
    vscode.commands.registerCommand("Node.ninit", runNinit),
    vscode.commands.registerCommand("nodejs-snippets-ai.initialize", runGenerateBackend),
    vscode.commands.registerCommand("nodejs-snippets-ai.addModule", runAddModule),
    vscode.commands.registerCommand("nodejs-snippets-ai.generateAuth", runGenerateAuth),
    vscode.commands.registerCommand("nodejs-snippets-ai.addAllUtilities", () => runAddUtilities("all")),
    vscode.commands.registerCommand("nodejs-snippets-ai.addUtilities", (target?: any) => runAddUtilities(target)),
    vscode.commands.registerCommand("nodejs-snippets-ai.generateComponent", (type?: ComponentType) => runGenerateComponent(type)),
    vscode.commands.registerCommand("nodejs-snippets-ai.setupSwagger", runSetupSwagger),
    vscode.commands.registerCommand("nodejs-snippets-ai.refreshSideMenu", () => {
      generatorsProvider.refresh();
      projectActionsProvider.refresh();
      snippetsExplorerProvider.refresh();
      void vscode.window.setStatusBarMessage("✔ Refreshed Node.js Side Menu", 2000);
    }),
    vscode.commands.registerCommand("nodejs-snippets-ai.insertSnippet", insertSnippetCommand)
  );
}

export function deactivate(): void {}
