using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Ayo.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddIamAuthorizationEngine : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "AccessPolicies",
                columns: table => new
                {
                    Id = table.Column<string>(type: "text", nullable: false),
                    OrganizationId = table.Column<string>(type: "text", nullable: false),
                    Code = table.Column<string>(type: "text", nullable: false),
                    Name = table.Column<string>(type: "text", nullable: false),
                    Effect = table.Column<string>(type: "text", nullable: false),
                    Priority = table.Column<int>(type: "integer", nullable: false),
                    ResourceCode = table.Column<string>(type: "text", nullable: false),
                    ActionCode = table.Column<string>(type: "text", nullable: false),
                    RequiredRoleId = table.Column<string>(type: "text", nullable: true),
                    RequiredGroupCode = table.Column<string>(type: "text", nullable: true),
                    AllowedSiteId = table.Column<string>(type: "text", nullable: true),
                    MaxRiskLevel = table.Column<string>(type: "text", nullable: true),
                    RequireBusinessHours = table.Column<bool>(type: "boolean", nullable: false),
                    Version = table.Column<int>(type: "integer", nullable: false),
                    Active = table.Column<bool>(type: "boolean", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AccessPolicies", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "ActionDefinitions",
                columns: table => new
                {
                    Id = table.Column<string>(type: "text", nullable: false),
                    OrganizationId = table.Column<string>(type: "text", nullable: false),
                    Code = table.Column<string>(type: "text", nullable: false),
                    Name = table.Column<string>(type: "text", nullable: false),
                    Description = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ActionDefinitions", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "IamGroups",
                columns: table => new
                {
                    Id = table.Column<string>(type: "text", nullable: false),
                    OrganizationId = table.Column<string>(type: "text", nullable: false),
                    Code = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    Name = table.Column<string>(type: "text", nullable: false),
                    Description = table.Column<string>(type: "text", nullable: false),
                    Active = table.Column<bool>(type: "boolean", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_IamGroups", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "IamUserRoles",
                columns: table => new
                {
                    Id = table.Column<string>(type: "text", nullable: false),
                    OrganizationId = table.Column<string>(type: "text", nullable: false),
                    UserId = table.Column<string>(type: "text", nullable: false),
                    RoleId = table.Column<string>(type: "text", nullable: false),
                    AssignedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    ExpiresAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_IamUserRoles", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "PolicyDecisionLogs",
                columns: table => new
                {
                    Id = table.Column<string>(type: "text", nullable: false),
                    OrganizationId = table.Column<string>(type: "text", nullable: false),
                    SubjectUserId = table.Column<string>(type: "text", nullable: true),
                    IdentityId = table.Column<string>(type: "text", nullable: true),
                    ResourceCode = table.Column<string>(type: "text", nullable: false),
                    ActionCode = table.Column<string>(type: "text", nullable: false),
                    Decision = table.Column<string>(type: "text", nullable: false),
                    Reason = table.Column<string>(type: "text", nullable: false),
                    MatchedPolicyId = table.Column<string>(type: "text", nullable: true),
                    SiteId = table.Column<string>(type: "text", nullable: true),
                    EvaluatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PolicyDecisionLogs", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "ResourceDefinitions",
                columns: table => new
                {
                    Id = table.Column<string>(type: "text", nullable: false),
                    OrganizationId = table.Column<string>(type: "text", nullable: false),
                    Code = table.Column<string>(type: "text", nullable: false),
                    Name = table.Column<string>(type: "text", nullable: false),
                    ResourceType = table.Column<string>(type: "text", nullable: false),
                    Criticality = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ResourceDefinitions", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "IamGroupMembers",
                columns: table => new
                {
                    GroupId = table.Column<string>(type: "text", nullable: false),
                    IdentityId = table.Column<string>(type: "text", nullable: false),
                    OrganizationId = table.Column<string>(type: "text", nullable: false),
                    AddedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_IamGroupMembers", x => new { x.GroupId, x.IdentityId });
                    table.ForeignKey(
                        name: "FK_IamGroupMembers_IamGroups_GroupId",
                        column: x => x.GroupId,
                        principalTable: "IamGroups",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "IamGroupRoles",
                columns: table => new
                {
                    GroupId = table.Column<string>(type: "text", nullable: false),
                    RoleId = table.Column<string>(type: "text", nullable: false),
                    OrganizationId = table.Column<string>(type: "text", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_IamGroupRoles", x => new { x.GroupId, x.RoleId });
                    table.ForeignKey(
                        name: "FK_IamGroupRoles_IamGroups_GroupId",
                        column: x => x.GroupId,
                        principalTable: "IamGroups",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_AccessPolicies_OrganizationId_Active_Priority",
                table: "AccessPolicies",
                columns: new[] { "OrganizationId", "Active", "Priority" });

            migrationBuilder.CreateIndex(
                name: "IX_AccessPolicies_OrganizationId_Code",
                table: "AccessPolicies",
                columns: new[] { "OrganizationId", "Code" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ActionDefinitions_OrganizationId_Code",
                table: "ActionDefinitions",
                columns: new[] { "OrganizationId", "Code" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_IamGroups_OrganizationId_Code",
                table: "IamGroups",
                columns: new[] { "OrganizationId", "Code" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_IamUserRoles_OrganizationId_UserId_RoleId",
                table: "IamUserRoles",
                columns: new[] { "OrganizationId", "UserId", "RoleId" });

            migrationBuilder.CreateIndex(
                name: "IX_PolicyDecisionLogs_OrganizationId_EvaluatedAt",
                table: "PolicyDecisionLogs",
                columns: new[] { "OrganizationId", "EvaluatedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_ResourceDefinitions_OrganizationId_Code",
                table: "ResourceDefinitions",
                columns: new[] { "OrganizationId", "Code" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "AccessPolicies");

            migrationBuilder.DropTable(
                name: "ActionDefinitions");

            migrationBuilder.DropTable(
                name: "IamGroupMembers");

            migrationBuilder.DropTable(
                name: "IamGroupRoles");

            migrationBuilder.DropTable(
                name: "IamUserRoles");

            migrationBuilder.DropTable(
                name: "PolicyDecisionLogs");

            migrationBuilder.DropTable(
                name: "ResourceDefinitions");

            migrationBuilder.DropTable(
                name: "IamGroups");
        }
    }
}
