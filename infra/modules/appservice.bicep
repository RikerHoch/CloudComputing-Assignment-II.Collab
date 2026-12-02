param location string
param appName string
param planName string
param planSku string
param instances int
param zoneRedundant bool
param appInsightsConnectionString string
resource plan 'Microsoft.Web/serverfarms@2024-04-01' = {
  name: planName
  location: location
  kind: 'linux'
  sku: { name: planSku, tier: 'PremiumV3', capacity: instances }
  properties: { reserved: true, zoneRedundant: zoneRedundant }
}
resource app 'Microsoft.Web/sites@2024-04-01' = {
  name: appName
  location: location
  kind: 'app,linux'
  identity: { type: 'SystemAssigned' }
  properties: {
    serverFarmId: plan.id
    httpsOnly: true
    siteConfig: {
      linuxFxVersion: 'NODE|24-lts'
      appCommandLine: 'npm start'
      alwaysOn: true
      healthCheckPath: '/api/health'
      ftpsState: 'Disabled'
      minTlsVersion: '1.2'
      appSettings: [
        { name: 'NODE_ENV', value: 'production' }
        { name: 'APP_MODE', value: 'cloud' }
        { name: 'PGSSLROOTCERT', value: 'ProjectImplementationPrintPortal/API/certs/azure-roots.pem' }
        { name: 'APPLICATIONINSIGHTS_CONNECTION_STRING', value: appInsightsConnectionString }
      ]
    }
  }
}
output hostName string = app.properties.defaultHostName
output principalId string = app.identity.principalId
