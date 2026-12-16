using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Ayo.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddEnterpriseIamPhase3Features : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "AllowException",
                table: "SoDConstraints",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "RoleAId",
                table: "SoDConstraints",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "RoleBId",
                table: "SoDConstraints",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "RuleType",
                table: "SoDConstraints",
                type: "text",
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<int>(
                name: "MaxRetries",
                table: "ProvisioningJobs",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "NextRetryAt",
                table: "ProvisioningJobs",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "AccessGroupCode",
                table: "PhysicalAccessGrants",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "AllowedDaysCsv",
                table: "PhysicalAccessGrants",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "EndHourUtc",
                table: "PhysicalAccessGrants",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "StartHourUtc",
                table: "PhysicalAccessGrants",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "AaGuid",
                table: "MfaEnrollments",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "AttestationFormat",
                table: "MfaEnrollments",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ExternalId",
                table: "Identities",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ExternalId",
                table: "IamGroups",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "UpdatedAt",
                table: "IamGroups",
                type: "timestamp with time zone",
                nullable: false,
                defaultValue: new DateTimeOffset(new DateTime(1, 1, 1, 0, 0, 0, 0, DateTimeKind.Unspecified), new TimeSpan(0, 0, 0, 0, 0)));

            migrationBuilder.AddColumn<string>(
                name: "LastTestStatus",
                table: "ConnectorConfigs",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "LastTestedAt",
                table: "ConnectorConfigs",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ProtectedAuthSecret",
                table: "ConnectorConfigs",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "IsTemporary",
                table: "AccessRequests",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "RequestType",
                table: "AccessRequests",
                type: "text",
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "RequestedPermissionKey",
                table: "AccessRequests",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "RequestedRoleId",
                table: "AccessRequests",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "RequireManagerOfTarget",
                table: "AccessPolicies",
                type: "boolean",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "RequiredAttributeKey",
                table: "AccessPolicies",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "RequiredAttributeValue",
                table: "AccessPolicies",
                type: "text",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "ApprovalDelegations",
                columns: table => new
                {
                    Id = table.Column<string>(type: "text", nullable: false),
                    OrganizationId = table.Column<string>(type: "text", nullable: false),
                    DelegatorUserId = table.Column<string>(type: "text", nullable: false),
                    DelegateUserId = table.Column<string>(type: "text", nullable: false),
                    Reason = table.Column<string>(type: "text", nullable: false),
                    StartsAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    EndsAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    Active = table.Column<bool>(type: "boolean", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ApprovalDelegations", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "OrgSecurityPolicies",
                columns: table => new
                {
                    OrganizationId = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    RequireMfaForAdmins = table.Column<bool>(type: "boolean", nullable: false),
                    RequireMfaForAllUsers = table.Column<bool>(type: "boolean", nullable: false),
                    AllowTotp = table.Column<bool>(type: "boolean", nullable: false),
                    AllowPasskeys = table.Column<bool>(type: "boolean", nullable: false),
                    SessionTimeoutMinutes = table.Column<int>(type: "integer", nullable: false),
                    RefreshTokenDays = table.Column<int>(type: "integer", nullable: false),
                    AllowedDomainsCsv = table.Column<string>(type: "text", nullable: false),
                    AuditRetentionDays = table.Column<int>(type: "integer", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_OrgSecurityPolicies", x => x.OrganizationId);
                });

            migrationBuilder.CreateIndex(
                name: "IX_Identities_OrganizationId_ExternalId",
                table: "Identities",
                columns: new[] { "OrganizationId", "ExternalId" });

            migrationBuilder.CreateIndex(
                name: "IX_ApprovalDelegations_OrganizationId_DelegateUserId_Active",
                table: "ApprovalDelegations",
                columns: new[] { "OrganizationId", "DelegateUserId", "Active" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ApprovalDelegations");

            migrationBuilder.DropTable(
                name: "OrgSecurityPolicies");

            migrationBuilder.DropIndex(
                name: "IX_Identities_OrganizationId_ExternalId",
                table: "Identities");

            migrationBuilder.DropColumn(
                name: "AllowException",
                table: "SoDConstraints");

            migrationBuilder.DropColumn(
                name: "RoleAId",
                table: "SoDConstraints");

            migrationBuilder.DropColumn(
                name: "RoleBId",
                table: "SoDConstraints");

            migrationBuilder.DropColumn(
                name: "RuleType",
                table: "SoDConstraints");

            migrationBuilder.DropColumn(
                name: "MaxRetries",
                table: "ProvisioningJobs");

            migrationBuilder.DropColumn(
                name: "NextRetryAt",
                table: "ProvisioningJobs");

            migrationBuilder.DropColumn(
                name: "AccessGroupCode",
                table: "PhysicalAccessGrants");

            migrationBuilder.DropColumn(
                name: "AllowedDaysCsv",
                table: "PhysicalAccessGrants");

            migrationBuilder.DropColumn(
                name: "EndHourUtc",
                table: "PhysicalAccessGrants");

            migrationBuilder.DropColumn(
                name: "StartHourUtc",
                table: "PhysicalAccessGrants");

            migrationBuilder.DropColumn(
                name: "AaGuid",
                table: "MfaEnrollments");

            migrationBuilder.DropColumn(
                name: "AttestationFormat",
                table: "MfaEnrollments");

            migrationBuilder.DropColumn(
                name: "ExternalId",
                table: "Identities");

            migrationBuilder.DropColumn(
                name: "ExternalId",
                table: "IamGroups");

            migrationBuilder.DropColumn(
                name: "UpdatedAt",
                table: "IamGroups");

            migrationBuilder.DropColumn(
                name: "LastTestStatus",
                table: "ConnectorConfigs");

            migrationBuilder.DropColumn(
                name: "LastTestedAt",
                table: "ConnectorConfigs");

            migrationBuilder.DropColumn(
                name: "ProtectedAuthSecret",
                table: "ConnectorConfigs");

            migrationBuilder.DropColumn(
                name: "IsTemporary",
                table: "AccessRequests");

            migrationBuilder.DropColumn(
                name: "RequestType",
                table: "AccessRequests");

            migrationBuilder.DropColumn(
                name: "RequestedPermissionKey",
                table: "AccessRequests");

            migrationBuilder.DropColumn(
                name: "RequestedRoleId",
                table: "AccessRequests");

            migrationBuilder.DropColumn(
                name: "RequireManagerOfTarget",
                table: "AccessPolicies");

            migrationBuilder.DropColumn(
                name: "RequiredAttributeKey",
                table: "AccessPolicies");

            migrationBuilder.DropColumn(
                name: "RequiredAttributeValue",
                table: "AccessPolicies");
        }
    }
}
