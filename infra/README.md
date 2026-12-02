# Bicep infrastructure starter — what it does and does not do

These files belong to the cleaned, single-root student project. They define a resource-group
**starter** with two modules and dev/prod parameters. They are not a complete
zone-resilient, private PostgreSQL cloud architecture.

| File | What it creates / configures |
| --- | --- |
| `main.bicep` | Calls app and monitoring modules with environment parameters |
| `modules/appservice.bicep` | Linux Node 24 App Service plan, system-assigned managed identity, health check, app settings |
| `modules/monitoring.bicep` | Log Analytics + workspace-based Application Insights |
| `parameters/dev.bicepparam` | NZ North development options and placeholder app name |
| `parameters/prod.bicepparam` | NZ North production options and placeholder app name |

## When quota is approved

1. In Azure Portal choose a subscription with approved NZ North Premium SKU
   quota. The current Azure for Students subscription previously reported
   **zero F1/B1 quota**. Do not create expensive Premium resources without
   authorisation and an institutionally approved budget.
2. Edit `appName` in `infra/parameters/dev.bicepparam` and `prod.bicepparam`
   (unique names). The sample parameters use P1v3 and 2 instances.
3. Check for Bicep CLI updates and validate the exact resource provider API
   versions and regional SKU support before provisioning.
4. Run (PowerShell):

   ```powershell
   az login
   az account set --subscription '<approved-subscription-id>'
   az group create --name rg-printportal-dev-nz --location newzealandnorth
   az deployment group what-if --resource-group rg-printportal-dev-nz --parameters infra/parameters/dev.bicepparam
   az deployment group create --resource-group rg-printportal-dev-nz --parameters infra/parameters/dev.bicepparam
   ```

5. Repeat for prod with different resource group and prod parameters.
6. Confirm zone redundancy and actual capacity in Azure Portal; the Bicep
   setting alone does not prove an outage could be survived.
7. Only set GitHub `APPLY_INFRA=true` after verifying the template and target
   resource group. The workflow's Bicep step is intentionally opt-in.

## Missing pieces required by the marking rubric

**To finish Task 2:** Provision Azure PostgreSQL Flexible Server, Entra DB
administrator, runtime Web App database principal, TLS trust, private network,
SQL migration and verify live read/write after restart.

**To finish Task 3:** Add PostgreSQL server and database, private VNet/subnets,
private DNS, Key Vault when necessary, diagnostic settings, RBAC and autoscale
rules as Bicep modules. Verify OIDC from a clean GitHub clone with no publish
profile. Bootstrap DB roles with a designated admin, not the app identity.

**To finish Task 4:** Obtain NZ North capacity for 2+ Premium instances and a
zone-redundant database. Configure/observe autoscale under load and demonstrate
regional NZ-only backups and a measured restore against RTO/RPO. Add customer/
staff authentication before using real data.

**To finish Task 5:** Capture live Application Insights requests, KQL queries,
alert firing, rollback, costs and an optimisation you *defer* with justification.

**Important:** The templates have not been deployed or compiled against the
user's actual Azure subscription in this environment. Validate before using.

Official docs:
- https://learn.microsoft.com/en-us/azure/templates/microsoft.web/2024-04-01/serverfarms
- https://learn.microsoft.com/en-us/azure/templates/microsoft.insights/2020-02-02/components
- https://learn.microsoft.com/en-us/azure/azure-resource-manager/bicep/deploy-to-resource-group

> **Merge note:** The lecturer's reference does not include a complete deployable infrastructure either. These Bicep files remain an explicitly incomplete student starter. Follow `docs/SETUP_AND_DEPLOY.md` for the manual Azure path, then finish the infrastructure assessment separately.
