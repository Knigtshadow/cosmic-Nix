/**
 * Nix MCP Server Manager
 */
'use strict';

class NixMcpManager {
  constructor(engineManager) {
    this.engine = engineManager;
  }

  getClientConfig() {
    const cli = this.engine.resolveBinary('cli') || 'bin/nix-cli.exe';
    return {
      mcpServers: {
        nix: {
          command: cli,
          args: ['mcp', '--bridge', String(this.engine.port)],
          env: { NIX_CONFIG_DIR: this.engine.getDataDir() },
        },
      },
    };
  }
}

module.exports = { NixMcpManager };
