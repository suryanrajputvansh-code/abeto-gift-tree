function buildDiscordPayload(gift, config) {
  const formattedTime = new Date(gift.createdAt).toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short'
  });

  const fields = [
    {
      name: 'Gift Box Design',
      value: `${gift.boxSummary} (${gift.box.material})`,
      inline: false
    },
    {
      name: 'Submitted',
      value: formattedTime,
      inline: true
    }
  ];

  if (gift.email) {
    fields.push({ name: 'Sender Email', value: gift.email, inline: true });
  }
  if (gift.phone) {
    fields.push({ name: 'Sender Phone', value: gift.phone, inline: true });
  }

  return {
    username: 'Abeto Gift Tree',
    content: `New gift left under **${config.treeTitle}** (for ${config.discordUsername})`,
    embeds: [
      {
        title: `Gift from ${gift.sender}`,
        description: gift.message,
        color: 0x1f3a2e,
        fields,
        timestamp: gift.createdAt,
        footer: {
          text: `Abeto • ${config.recipientName}`
        }
      }
    ]
  };
}

async function sendDiscordWebhook(gift, config, fetchImpl = fetch) {
  if (!config.discordWebhookUrl) {
    return { sent: false, reason: 'not_configured' };
  }

  const payload = buildDiscordPayload(gift, config);
  const response = await fetchImpl(config.discordWebhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`Discord webhook HTTP ${response.status}: ${text.slice(0, 200)}`);
  }

  return { sent: true };
}

async function sendDiscordBotDm(gift, config, fetchImpl = fetch) {
  if (!config.discordBotToken || !config.discordDmUserId) {
    return { sent: false, reason: 'not_configured' };
  }

  const headers = {
    Authorization: `Bot ${config.discordBotToken}`,
    'Content-Type': 'application/json'
  };

  const dmChannelRes = await fetchImpl('https://discord.com/api/v10/users/@me/channels', {
    method: 'POST',
    headers,
    body: JSON.stringify({ recipient_id: config.discordDmUserId })
  });

  if (!dmChannelRes.ok) {
    const text = await dmChannelRes.text().catch(() => '');
    throw new Error(`Discord DM channel HTTP ${dmChannelRes.status}: ${text.slice(0, 200)}`);
  }

  const dmChannel = await dmChannelRes.json();
  const payload = buildDiscordPayload(gift, config);
  const msgRes = await fetchImpl(`https://discord.com/api/v10/channels/${dmChannel.id}/messages`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      content: payload.content,
      embeds: payload.embeds
    })
  });

  if (!msgRes.ok) {
    const text = await msgRes.text().catch(() => '');
    throw new Error(`Discord DM message HTTP ${msgRes.status}: ${text.slice(0, 200)}`);
  }

  return { sent: true };
}

async function sendNtfyNotification(gift, config, fetchImpl = fetch) {
  if (!config.ntfyTopic) {
    return { sent: false, reason: 'not_configured' };
  }

  const url = `${config.ntfyServer}/${encodeURIComponent(config.ntfyTopic)}`;
  const response = await fetchImpl(url, {
    method: 'POST',
    headers: {
      Title: `New gift from ${gift.sender}`,
      Priority: 'high',
      Tags: 'gift,christmas_tree'
    },
    body: `${gift.message}\n\nBox: ${gift.boxSummary} (${gift.box.material})`
  });

  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`ntfy HTTP ${response.status}: ${text.slice(0, 200)}`);
  }

  return { sent: true };
}

async function notifyNewGift(gift, config, fetchImpl = fetch) {
  const results = {
    webhook: { sent: false, reason: 'not_configured' },
    botDm: { sent: false, reason: 'not_configured' },
    ntfy: { sent: false, reason: 'not_configured' }
  };

  try {
    results.webhook = await sendDiscordWebhook(gift, config, fetchImpl);
  } catch (err) {
    results.webhook = { sent: false, reason: 'error', error: err.message };
  }

  try {
    results.botDm = await sendDiscordBotDm(gift, config, fetchImpl);
  } catch (err) {
    results.botDm = { sent: false, reason: 'error', error: err.message };
  }

  try {
    results.ntfy = await sendNtfyNotification(gift, config, fetchImpl);
  } catch (err) {
    results.ntfy = { sent: false, reason: 'error', error: err.message };
  }

  return results;
}

module.exports = {
  buildDiscordPayload,
  sendDiscordWebhook,
  sendDiscordBotDm,
  sendNtfyNotification,
  notifyNewGift
};
