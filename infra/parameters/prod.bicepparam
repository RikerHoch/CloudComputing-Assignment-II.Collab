using '../main.bicep'
param environment = 'prod'
param location = 'newzealandnorth'
// Replace with a unique Azure App Service name before deploying.
param appName = 'printportal-prod-replace-this'
param planSku = 'P1v3'
param instances = 2
param zoneRedundant = true
