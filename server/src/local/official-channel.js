// A legacy installation may have repurposed its initial channel as a relay.
// Never redirect it, or its credentials, to the official service.
export const officialOrigin = "https://api.ahabird.com"
export const officialChannel = (channel) =>
  channel?.id === "default" && channel.baseUrl === officialOrigin + "/v1"

export const isAhaBirdRelay = (connection) =>
  connection.protocol === "ahabird" && connection.baseUrl === officialOrigin + "/v1"
