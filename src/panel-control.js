export const WELCOME_CHANNEL = '1554584504633659443';
export const CLUB_GUILD = '1554566356698136657';

export function validEntrance(gate) {
  return Boolean(
    gate &&
    gate.mode === 'wallet' &&
    gate.channelId === WELCOME_CHANNEL &&
    gate.roleId &&
    gate.messageId
  );
}

export function authorizedPanel(interaction, gate, guildId) {
  return Boolean(
    gate &&
    interaction.guildId === guildId &&
    interaction.channelId === gate.channelId &&
    interaction.message?.id === gate.messageId
  );
}

export function replacementGate(gate, messageId) {
  if (!validEntrance(gate) || !messageId ||
      messageId === gate.messageId || gate.previousMessageId) {
    throw new Error('Invalid panel replacement');
  }

  return {
    ...gate,
    messageId,
    previousMessageId: gate.messageId,
  };
}

export function rollbackGate(gate) {
  if (!validEntrance(gate) || !gate.previousMessageId) {
    throw new Error('No rollback panel available');
  }

  const restored = {
    ...gate,
    messageId: gate.previousMessageId,
  };

  delete restored.previousMessageId;
  return restored;
}

export function createPanelLock() {
  let busy = false;

  return {
    get busy() {
      return busy;
    },

    async run(operation, onBusy) {
      if (busy) return onBusy();

      busy = true;

      try {
        return await operation();
      } finally {
        busy = false;
      }
    },
  };
}
