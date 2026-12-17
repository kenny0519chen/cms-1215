using System.ComponentModel.DataAnnotations;

namespace CMS.API.Models;

public class ApiKeyRequest
{
    [Required, StringLength(50)]
    public string Name { get; set; } = "";
}
