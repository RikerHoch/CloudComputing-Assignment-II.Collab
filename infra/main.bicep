// Reproducible App Service + monitoring starter. Database is provisioned separately.
// Do not claim zone/data residency until a supported NZ North quota is approved.
targetScope = 'resourceGroup'
@allowed(['dev','prod'])
param environment string
@description('Prefer newzealandnorth; the student subscription currently lacks quota.')
param location string = 'newzealandnorth'
@description('Must be globally unique.')
param appName string
@description('Premium v3 is required for zone redundancy; requires approved paid quota.')
param planSku string = 'P1v3'
@minValue(1)
param instances int = 2
param zoneRedundant bool = true

module observe './modules/monitoring.bicep' = {
  name: 'monitoring-${environment}'
  params: { location: location, prefix: 'printportal-${environment}' }
}
module web './modules/appservice.bicep' = {
  name: 'appservice-${environment}'
  params: {
    location: location
    appName: appName
    planName: 'asp-printportal-${environment}'
    planSku: planSku
    instances: instances
    zoneRedundant: zoneRedundant
    appInsightsConnectionString: observe.outputs.connectionString
  }
}
output url string = 'https://${web.outputs.hostName}'
output appPrincipalId string = web.outputs.principalId
output workspaceId string = observe.outputs.workspaceId
